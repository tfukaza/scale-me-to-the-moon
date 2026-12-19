import type { InfrastructureRun, VisitMiss } from '../../game/infrastructure/runtime';
import { connects, type AddressLookup } from '../../game/infrastructure/regions';
import type { TrafficStay } from '../../game/traffic';
import type { Cluster } from './advanced-fleet-cluster';
import type { HostedPods } from './hosted-pods';
import type { Application, Fitted, Mark } from './types';

export interface RegionalStop {
	readonly pad: number;
	readonly host: string;
	readonly hostPad: number;
	readonly pod: number;
	readonly slot: number;
	readonly arrive: number;
	readonly refused: boolean;
	readonly wait?: Mark;
	/** The reserved interval. No CPU time is booked on refusal. */
	readonly start?: number;
	readonly end?: number;
	/** The Pod vanished during this reservation, possibly before it began. */
	cutAt?: number;
}

export interface RegionalFailure {
	readonly kind: 'dns' | 'fiber' | 'power' | 'link' | 'deadline' | 'refused' | 'skipped' | 'unwired' | 'unavailable';
	readonly pad: number;
	readonly at: number;
	/** An earlier wait may dominate a timeout observed at a different pad. */
	delay?: string;
}

const reason: Record<RegionalFailure['kind'], string> = {
	dns: 'No answer', fiber: 'Public fiber down', power: 'Power lost', link: 'Private link down',
	deadline: 'Deadline reached', refused: 'Pod refused', skipped: 'Required call skipped',
	unwired: 'No private link', unavailable: 'Unavailable',
};

export interface RegionalRoute {
	dns?: Mark;
	readonly id?: number;
	readonly due: number;
	readonly entry?: number;
	readonly legs: Mark[];
	readonly stops: RegionalStop[];
	failure?: RegionalFailure;
}

interface Load {
	pad: number;
	count: NonNullable<Fitted['admissions']>;
	first?: Mark;
}

/** The public entrance and the private dependency can share a host.
 * Record service admissions at their respective mouths before the journal
 * samples responses. DNS misses and severed flights never enter this count. */
export class RegionalIntake {
	readonly routes = new Map<AddressLookup, RegionalRoute>();
	private readonly pending = new Map<number, RegionalRoute>();
	private readonly interrupted: RegionalRoute[] = [];
	private readonly longestWait = new Map<number, { pad: number; at: number; until: number }>();
	private readonly loads = new Map<number, Load>();
	private readonly refused = new Map<number, Load>();
	private readonly delays = new Map<number, { count: number; first?: Mark; spent: number }>();

	constructor(private readonly card: Application<Cluster>, private readonly run: InfrastructureRun, private readonly hosts: HostedPods) {
		const fiber = card.fiber;
		if (!fiber) return;
		run.onDispatch = (_at, due, _service, id) => {
			const call = run.network.lastLookup;
			if (!call) return;
			const entry = call.address === undefined ? undefined : card.services[call.address];
			const route: RegionalRoute = { id, due, entry, legs: [], stops: [] };
			this.routes.set(call, route);
			if (id !== undefined) this.pending.set(id, route);
		};
		run.onAdmission = (stay, region, entry, pod) => {
			const pad = entry ? card.services[region] : fiber.destination;
			if (pad === undefined) return;
			const wait = this.arrive(pad, stay);
			// Traffic recycles stays. Capture the reservation at admission,
			// including the chosen Pod when it could not fit the read.
			this.pending.get(stay.id)?.stops.push({
				pad, host: stay.node, hostPad: hosts.pads.get(stay.node) ?? pad, pod, slot: hosts.slot(pod),
				arrive: stay.arrive, refused: stay.rejected, wait,
				start: stay.rejected ? undefined : stay.start, end: stay.rejected ? undefined : stay.end,
			});
		};
	}

	private arrive(pad: number, stay: Readonly<TrafficStay>) {
		let load = this.loads.get(pad);
		if (!load) {
			const count = { reached: 0, waited: 0, refused: 0, events: [] };
			this.hosts.fitted[pad].admissions = count;
			load = { pad, count };
			this.loads.set(pad, load);
		}
		const { id, arrive, start } = stay;
		load.count.reached++;
		if (stay.rejected) {
			load.count.refused++;
			// The runtime reports the failed response on this same tick.
			this.refused.set(id, load);
		} else if (start > arrive) {
			load.count.waited++;
			const wait = {
				at: arrive, until: start, pad, key: id, deliveryId: id, op: 'wait', waitingFor: 'read',
				text: '#' + id + ' · waiting for a Pod',
			} satisfies Mark;
			load.count.events.push(wait);
			const prior = this.longestWait.get(id);
			if (!prior || start - arrive > prior.until - prior.at) this.longestWait.set(id, wait);
			return wait;
		}
	}

	/** Retire queue evidence on every response, including unsampled successes.
	 * A refusal occurs at arrival, before the receiving Pod reserves any time. */
	response(id: number, at: number, outcome: Mark, sample: boolean, privateDeadline?: number) {
		const route = this.pending.get(id);
		this.pending.delete(id);
		const wait = this.longestWait.get(id);
		this.longestWait.delete(id);
		const load = this.refused.get(id);
		if (!load) {
			if (route && outcome.op === 'drop' && at >= route.due && outcome.lookup)
				this.delay(route, outcome, sample, (route.due - outcome.lookup.at) / 2, wait);
			return;
		}
		this.refused.delete(id);
		const { pad } = load;
		const loss = { kind: 'refused' as const, at, from: pad };
		if (!sample) load.count.events.push({ at, pad, key: id, op: 'drop', loss, text: '#' + id + ' refused' });
		outcome.loss = loss;
		const name = this.card.pads[pad].name;
		outcome.diagnosis = { pad, summary: name + ' · Pod refused #' + id };
		if (privateDeadline !== undefined) {
			const prior = wait
				? this.card.pads[wait.pad].name + ' queue ' + Number((wait.until - wait.at).toFixed(2)) + ' ms'
				: 'No earlier Pod wait';
			const left = Number((privateDeadline - at).toFixed(2));
			outcome.text = prior + ' · ' + name + ' refused #' + id + ' with ' + left + ' ms left';
		} else {
			outcome.text = name + ' · #' + id + ' refused · Too little time for a Pod to finish';
		}
		if (sample) load.first ??= outcome;
	}

	/** At most one serial step can consume more than half a read's budget.
	 * The leg ending at the circuit includes queueing and serialization.
	 * Propagation is a separate leg. Never count time beyond the deadline. */
	private delay(
		route: RegionalRoute,
		outcome: Mark,
		sample: boolean,
		half: number,
		wait?: { pad: number; at: number; until: number },
	) {
		let spent = wait ? Math.min(wait.until, route.due) - wait.at : 0;
		let pad = wait?.pad;
		for (const leg of route.legs) {
			if (leg.pad !== this.card.fiber?.wan || leg.departed === undefined) continue;
			const send = Math.min(leg.cutAt ?? leg.at, route.due) - leg.departed;
			if (send > spent) {
				spent = send;
				pad = leg.pad;
			}
		}
		if (pad === undefined || spent <= half) return;
		let delay = this.delays.get(pad);
		if (!delay) this.delays.set(pad, delay = { count: 0, spent: 0 });
		delay.count++;
		if (sample && !delay.first) {
			delay.first = outcome;
			delay.spent = spent;
		}
	}

	/** Locate the failure at the point the caller actually reached.
	 * An unavailable public entrance does not interrupt private traffic. */
	failure(route: RegionalRoute, call: AddressLookup, outcome: Mark, path?: 'public' | 'private',
		miss?: VisitMiss, entryWorkload?: string) {
		const { dns, destination, wan } = this.card.fiber!;
		const { at, loss } = outcome;
		const { entry, legs, stops } = route;
		const { network, plan } = this.run;
		const home = call.address;
		const fail = (kind: RegionalFailure['kind'], pad: number) => { route.failure = { kind, pad, at }; };
		if (home === undefined || entry === undefined) return fail('dns', dns);
		if (loss?.kind === 'refused') return fail('refused', loss.from);
		if (miss === 'skipped') return fail('skipped', destination);
		const last = legs.at(-1);
		const crossing = last?.from === wan || last?.pad === wan;
		if (miss === 'deadline') return fail('deadline', crossing ? wan : last?.pad === 0 ? entry : last?.pad ?? entry);
		if (miss === 'offline') this.interrupted.push(route);
		if (network.down('region', home, at)) return fail('power', entry);
		if (!call.admitted || path === 'public' || (miss === 'interrupted' && !network.publicUp(home, at)))
			return fail('fiber', entry);
		if (miss === 'offline') return fail('unavailable', stops.at(-1)?.pad ?? entry);
		if (path === 'private' || crossing) {
			const target = plan.workloads.find(w => w.id === entryWorkload)?.calls;
			const remote = target?.includes('/') ? target.split('/')[0] : home;
			if (network.down('region', remote, at)) return fail('power', this.card.services[remote] ?? destination);
			const link = plan.links.find(l => connects(l, home, remote));
			if (!link && remote !== home) return fail('unwired', wan);
			if (link && !network.available(link, at)) return fail('link', wan);
			return fail('unavailable', remote !== home ? wan : destination);
		}
		fail('unavailable', stops.length ? destination : entry);
	}

	/** The engine may observe an evicted Pod only at the reserved finish.
	 * Use the actual placement change for the earlier physical interruption. */
	finish(outcomes: ReadonlyMap<AddressLookup, Mark>, resolutions: ReadonlyMap<AddressLookup, Mark>) {
		// A queued reservation may extend past close. Its Pod can disappear
		// before the runtime has a chance to report that failure to the caller.
		for (const route of this.pending.values()) {
			const stop = route.stops.at(-1);
			if (stop?.end !== undefined && stop.end > this.run.now) this.interrupted.push(route);
		}
		for (const route of this.interrupted) {
			const stop = route.stops.at(-1);
			if (!stop || stop.end === undefined || (route.failure && route.failure.at !== stop.end)) continue;
			const cut = this.hosts.fitted[stop.hostPad].host?.placements.find(frame =>
				frame.at >= stop.arrive && frame.at <= stop.end! &&
				!frame.pods.some(p => p.id === stop.pod && (p.ready || p.draining)));
			if (!cut) continue;
			stop.cutAt = cut.at;
			if (stop.wait && cut.at < stop.start!) stop.wait.until = cut.at;
			route.failure = { kind: cut.phase === 'offline' ? 'power' : 'unavailable', pad: stop.hostPad, at: cut.at };
		}
		// Preserve the journal's preference for actionable cached misses
		// before labeling coincident losses elsewhere on the board.
		for (const [call, route] of this.routes) {
			if (!call.cached) route.dns = resolutions.get(call);
			if (!route.failure) continue;
			const outcome = outcomes.get(call);
			const { kind, pad } = route.failure;
			if (outcome) outcome.diagnosis ??= { pad, summary: this.card.pads[pad].name + ' · ' + reason[kind] };
		}
	}

	/** Prefer a measured capacity problem over a coincidental earlier
	 * fault only when this service explains most of the missing replies. */
	majority(misses: number) {
		for (const { count, first, pad } of this.loads.values()) {
			if (!first || count.refused * 2 <= misses) continue;
			const note = this.card.pads[pad].name + ' · ' + count.reached + ' arrived · ' +
				count.waited + ' waited · ' + count.refused + ' refused';
			return { first, note };
		}
		for (const [pad, { count, first, spent }] of this.delays) {
			if (!first || count * 2 <= misses) continue;
			const step = this.card.pads[pad].name + (pad === this.card.fiber?.wan ? ' send' : ' queue');
			first.diagnosis = { pad, summary: step + ' · ' + Number(spent.toFixed(2)) + ' ms' };
			const failure = first.lookup && this.routes.get(first.lookup)?.failure;
			if (failure) failure.delay = first.diagnosis.summary;
			return { first, note: count + ' missed reads spent over half their time on ' + step + '.' };
		}
	}

}
