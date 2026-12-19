import type { AddressLookup } from '../../game/infrastructure/regions';
import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';
import { DockTrace } from './dock-trace';
import type { RegionalRoute } from './regional-intake';
import { AddressPace } from './address-pace';
import { FlightTrace } from './flight-trace';
import { cableKey } from './cable-key';
import type { StationView } from './playback';
import { ServiceContacts } from './service-contacts';
import { ServiceCounter } from './service-counter';
import type { DnsPose } from './dns-machine';

/** Screen ms for one resolver turn and for the public entrance to close or open. */
export const resolverStroke = 440;
export const closureStroke = 180;

export interface AddressLog {
	readonly client: number;
	readonly server: number;
	readonly lookups: readonly AddressLookup[];
	readonly outcomes: ReadonlyMap<AddressLookup, Mark>;
	readonly routes?: ReadonlyMap<AddressLookup, RegionalRoute>;
	readonly sites?: ReadonlyMap<string, number>;
	/** Logical services and the physical hosts that carried their Pods. */
	readonly hosts?: ReadonlyMap<number, readonly number[]>;
}

function latest<T extends { at: number }>(log: readonly T[], t: number): number {
	let lo = 0, hi = log.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (log[mid].at <= t) lo = mid + 1;
		else hi = mid;
	}
	return lo - 1;
}

export interface Visit {
	at: number;
	call: AddressLookup;
	outcome?: Mark;
	route?: RegionalRoute;
	missed: number;
	next?: number;
	refresh?: number;
}

/** DNS answers belong to a service and a group of callers. Each visit is a
 * new read. Expiry alone never issues a request or retries a failed one. */
export class AddressTrace {
	readonly counters = new Map<number, ServiceCounter>();
	readonly entrances = new Map<number, string>();
	private readonly groups = new Map<string, Map<number, Visit[]>>();
	private readonly fresh: AddressLookup[] = [];
	private readonly turns: { at: number; call: AddressLookup }[] = [];
	private readonly contacts = new Map<string, DnsPose['bearing']>();
	private readonly tuner: DnsPose = { pulse: 0, bearing: 0, blocked: false };
	private selected: Visit[] = [];
	dock?: DockTrace;
	flight?: FlightTrace;
	scale: ReplayScale;
	example?: Visit;
	private readonly stroke = resolverStroke;
	private readonly changes: number[] = [];

	constructor(readonly log: AddressLog, private readonly pace: ReplayScale, flights: FlightTrace) {
		this.scale = pace;
		if (log.hosts?.size) {
			const contacts = new ServiceContacts(log);
			for (const [pad, hosts] of log.hosts) this.counters.set(pad, new ServiceCounter(pad, hosts, contacts));
		}
		if (log.sites) for (const [address, pad] of log.sites) this.entrances.set(pad, address);
		if (log.sites && this.entrances.size === 2) {
			// Wire the two contacts in installation order. Reframing the camera
			// never changes which contact represents an address.
			const first = Math.min(...this.entrances.keys());
			for (const [address, pad] of log.sites) this.contacts.set(address, pad === first ? -1 : 1);
		}
		for (const pad of this.entrances.keys()) {
			const cuts = flights.cuts.get(cableKey(log.client, pad));
			if (cuts) for (const cut of cuts) {
				this.changes.push(cut.at);
				if (cut.until !== undefined) this.changes.push(cut.until);
			}
		}
		this.changes.sort((a, b) => a - b);
		for (const call of log.lookups) {
			let service = this.groups.get(call.service);
			if (!service) this.groups.set(call.service, service = new Map());
			let visits = service.get(call.cohort);
			if (!visits) service.set(call.cohort, visits = []);
			const previous = visits.at(-1);
			if (previous) previous.next = call.at;
			const missed = call.admitted || !call.cached ? 0 :
				1 + (previous?.call.issued === call.issued ? previous.missed : 0);
			visits.push({ at: call.at, call, outcome: log.outcomes.get(call), route: log.routes?.get(call), missed });
			if (call.cached) continue;
			this.fresh.push(call);
			// The arm can complete only one stroke at a time. Overlapping
			// resolutions still light the contact at their own timestamps.
			const at = pace.screenAt(call.at);
			if ((this.turns.at(-1)?.at ?? -Infinity) + this.stroke <= at) this.turns.push({ at, call });
		}
		for (const service of this.groups.values()) for (const visits of service.values()) {
			let refresh: number | undefined;
			for (let i = visits.length - 1; i >= 0; i--) {
				const visit = visits[i];
				visit.refresh = refresh;
				if (!visit.call.cached) refresh = visit.at;
			}
		}
		this.follow(log.lookups[0]);
	}

	setExample(call?: AddressLookup) {
		call ??= this.log.lookups.findLast(l => this.log.outcomes.get(l)?.op === 'reply') ?? this.log.lookups.at(-1);
		if (call) this.example = this.groups.get(call.service)?.get(call.cohort)?.find(v => v.call === call);
	}

	/** After a rebuild, compare the same scheduled read. An address, Pod
	 * or delivery ID can change as a consequence of the player's edit. */
	matching(call?: AddressLookup) {
		if (!call) return;
		return this.groups.get(call.service)?.get(call.cohort)?.find(v => v.at === call.at);
	}

	/** An edit keeps an unfinished read at the cursor, or a resolved one
	 * at its new result. Never follow a different crew's journal sample. */
	refit(prior: Visit, now: number) {
		const next = this.matching(prior.call);
		if (!next) return;
		this.follow(next.call);
		if (prior.outcome && now >= prior.outcome.at && next.outcome) return next.outcome.at;
		return Math.min(now, next.outcome?.at ?? now);
	}

	follow(call?: AddressLookup) {
		if (!call) return;
		const visits = this.groups.get(call.service)?.get(call.cohort);
		if (!visits || this.selected === visits) return;
		this.selected = visits;
		// Reuse the full dock's ledger and conveyor timing. Other crews
		// cannot displace this group's slip or clear its copy mid-stroke.
		const stops: Mark[] = [];
		const legs: Mark[] = [];
		for (const { route, outcome } of visits) {
			if (outcome) stops.push(outcome);
			if (!route) continue;
			if (route.dns) legs.push(route.dns);
			legs.push(...route.legs);
			if (outcome?.loss && !route.legs.includes(outcome)) legs.push({ ...outcome, from: undefined });
		}
		this.dock = new DockTrace(stops, this.log.client);
		this.scale = new AddressPace(visits, this.changes);
		this.flight = new FlightTrace(legs, this.scale, 100);
	}

	seek(now: number, stations: readonly StationView[]) {
		this.dock?.seek(now);
		this.flight?.seek(now);
		const route = this.visit(now)?.route;
		for (const counter of this.counters.values()) counter.seek(now, stations, route);
	}

	/** An unreachable cached entrance is explained by the original answer
	 * and the next resolution. An admitted read has its own complete trip. */
	watch(visit: Visit) {
		this.follow(visit.call);
		const last = visit.missed ? (visit.refresh === undefined ? this.selected.at(-1) : this.visit(visit.refresh)) : visit;
		const result = last?.outcome;
		const end = result?.at ?? last?.at ?? visit.at;
		// Settle the physical lift during real idle time only. The receipt
		// and the customer's latency retain their exact delivery tick.
		const until = result?.op === 'reply' && (last?.next ?? Infinity) > end + 5 ? end + 5 : end;
		const start = visit.missed ? visit.call.issued : visit.at;
		return { from: start < until ? start : Math.max(0, this.scale.simulatedAt(this.scale.screenAt(start) - 500)), until };
	}

	contact(pad: number, now: number) {
		const route = this.visit(now)?.route;
		if (!route) return;
		for (const stop of route.stops) {
			if (stop.hostPad !== pad || now < stop.arrive) continue;
			if (stop.refused ? now === stop.arrive : now < (stop.cutAt ?? stop.end ?? stop.arrive)) return stop;
		}
	}

	/** A wait belongs to the service where time was spent, even if a
	 * later Pod is the one that finally turns the request away. */
	queued(pad: number, now: number) {
		const route = this.visit(now)?.route;
		if (route) for (const stop of route.stops)
			if (stop.pad === pad && stop.wait && stop.arrive <= now) return stop.wait;
	}

	remaining(pad: number, now: number) {
		const route = this.visit(now)?.route;
		if (route?.failure?.kind !== 'refused' || route.failure.pad !== pad || now < route.failure.at) return;
		return Math.max(0, route.due - route.failure.at);
	}

	visit(now: number): Visit | undefined {
		return this.selected[latest(this.selected, now)];
	}

	lit(pad: number, now: number) {
		const v = this.visit(now);
		return v?.route?.entry === pad && v.call.admitted && (now < v.call.expires || now <= (v.outcome?.at ?? v.at));
	}

	closure(pad: number, flights: FlightTrace, now: number, reduced: boolean, tracking: boolean) {
		const cuts = flights.cuts.get(cableKey(this.log.client, pad));
		const scale = tracking ? this.scale : this.pace;
		if (!cuts) return 0;
		const cut = cuts[latest(cuts, now)];
		if (!cut) return 0;
		const until = cut.until ?? Infinity;
		const closing = now < until;
		const edge = closing ? cut.at : until;
		const stroke = reduced ? 1 : Math.min(1, (scale.screenAt(now) - scale.screenAt(edge)) / closureStroke);
		return closing ? Math.max(0.01, stroke) : 1 - stroke;
	}

	/** While following one group, only its actual response reaches the lift. */
	reply(now: number) {
		const outcome = this.visit(now)?.outcome;
		if (outcome?.op === 'reply' && now >= outcome.at) return outcome;
	}

	resolver(now: number, reduced: boolean, tracking = false): Readonly<DnsPose> {
		const scale = tracking ? this.scale : this.pace;
		const t = scale.screenAt(now);
		const turn = tracking ? undefined : this.turns[latest(this.turns, t)];
		const visit = tracking ? this.visit(now)?.call : undefined;
		const call = visit?.cached ? undefined : visit ?? turn?.call;
		const start = turn?.at ?? (call ? scale.screenAt(call.at) : -Infinity);
		const active = call !== undefined && t - start < this.stroke;
		const outcome = active || tracking ? call : this.fresh[latest(this.fresh, now)];
		this.tuner.pulse = active ? reduced ? 0.5 : Math.max(0.01, (t - start) / this.stroke) : 0;
		this.tuner.bearing = outcome?.address === undefined ? 0 : this.contacts.get(outcome.address) ?? 0;
		this.tuner.blocked = !!outcome && outcome.address === undefined;
		return this.tuner;
	}
}

/** Name the contact under the playhead. A later refusal or skipped
 * dependency must never appear on the outward trip. */
export function activity(visit: Visit, now: number, pads: readonly { name: string }[]) {
	const route = visit.route;
	if (!route) return;
	const failure = route.failure;
	if (failure && now >= failure.at) {
		const place = pads[failure.pad].name;
		switch (failure.kind) {
			case 'dns': return 'No DNS answer';
			case 'refused': return place + ' · Pod refused';
			case 'deadline': return failure.delay ? 'Timed out · ' + failure.delay : place + ' · Timed out';
			case 'skipped': return place + ' skipped';
			case 'unwired': return place + ' disconnected';
			case 'unavailable': return place + ' unavailable';
			case 'link': return place + ' cut';
			case 'power':
			case 'fiber':
				return place + (failure.kind === 'power' ? ' off' : ' fiber cut') +
					(visit.missed ? ' · ' + visit.missed + ' missed' : '');
		}
	}
	if (visit.outcome && now >= visit.outcome.at) return;
	for (const stop of route.stops) {
		if (now >= stop.arrive && now < (stop.cutAt ?? stop.end ?? stop.arrive))
			return pads[stop.pad].name + (now < stop.start! ? ' · Waiting' : ' · On Pod');
	}
	for (const leg of route.legs) {
		if (leg.from === undefined || leg.from === route.legs[0]?.from || now < (leg.departed ?? leg.at) ||
			now >= (leg.cutAt ?? leg.at)) continue;
		if (visit.call.address && leg.from === route.entry && leg.op !== 'reply') {
			const elapsed = leg.departed === undefined ? '' : ' · ' + Math.floor(now - leg.departed) + ' ms';
			return 'To ' + pads[leg.pad].name + elapsed;
		}
		return pads[leg.from].name + ' → ' + pads[leg.pad].name;
	}
}
