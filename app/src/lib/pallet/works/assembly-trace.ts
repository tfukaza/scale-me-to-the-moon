import type { ReplayPace } from './replay-pace';
import type { AssemblyAttempt, AssemblyReplay, AssemblyVisit } from './assembly-orders';
import type { VisitFocus } from '../../game/resources/client';
import type { Mark, Receipt } from './types';
import { handoffs, interruptions, jobTime, sameSubmission } from './attempt-replay';

export type Interruption = ReturnType<typeof interruptions>[number];

export interface AssemblyWindow {
	readonly kit: AssemblyVisit;
	readonly title: string;
	readonly from: number;
	readonly until: number;
	readonly index?: number;
	/** The player stepped back from this dispatch to its previous occupant. */
	readonly handoff?: AssemblyAttempt;
}

export function kitLabel(v: AssemblyVisit) {
	return (v.customer ? v.customer.name + ' · ' : '') + (v.product === 'rendered' ? 'Film #' : 'Kit ') + v.key;
}

function settled(v: AssemblyVisit, time: number) {
	return v.outcome.stage !== 'Held' && v.outcome.at <= time;
}

/** Follow a single submission even when an entire wave has identical
 * timestamps. A booked end is never evidence that a kit was delivered. */
export class AssemblyTrace {
	private readonly byMark = new Map<Mark, AssemblyVisit>();
	private readonly indices = new Map<Mark, number>();
	private readonly order = new Map<AssemblyVisit, number>();
	private readonly byId = new Map<number, AssemblyVisit>();
	private readonly releases;
	private readonly stops: readonly AssemblyVisit[];
	private readonly shipped: readonly AssemblyVisit[];
	readonly kits: readonly AssemblyVisit[];
	readonly films: number;
	readonly interruptions;
	private readonly projected: readonly AssemblyVisit[];
	private readonly mixed: boolean;
	inspecting = false;
	current: AssemblyVisit;
	pinned?: AssemblyVisit;
	attempt?: AssemblyAttempt;
	resultIndex?: number;
	completed = 0;
	screened = 0;
	moving = 0;
	working = 0;

	constructor(data: AssemblyReplay, private readonly receipt: Receipt) {
		this.kits = data.visits;
		this.interruptions = interruptions(this.kits, receipt);
		this.releases = handoffs(this.kits);
		this.films = this.kits.filter(v => v.product === 'rendered').length;
		this.current = data.visits[0];
		this.stops = data.visits.filter(v => v.outcome.stage !== 'Held').sort((a, b) => a.outcome.at - b.outcome.at);
		this.shipped = this.stops.filter(v => v.outcome.stage === 'Result' && v.outcome.slip?.complete);
		this.projected = this.shipped.filter(v => v.outcome.product === 'rendered');
		for (const [i, v] of data.visits.entries()) {
			this.order.set(v, i);
			this.byId.set(v.id, v);
			this.byMark.set(v.queued, v);
			this.byMark.set(v.outcome, v);
			for (const a of v.attempts) {
				this.byMark.set(a.queued, v);
				this.byMark.set(a.work, v);
			}
		}
		receipt.marks.forEach((m, i) => this.indices.set(m, i));
		this.mixed = receipt.marks.some(m => m.slip && !this.byMark.has(m));
	}

	owner(mark?: Mark) {
		return mark && this.byMark.get(mark);
	}

	job(id: number) {
		return this.byId.get(id);
	}

	refit(before?: AssemblyVisit) {
		return before && this.kits.find(v => sameSubmission(v, before));
	}

	forCustomer(visit?: VisitFocus) {
		if (visit?.submission === undefined) return;
		return this.kits.find(v => v.key === visit.submission &&
			v.queued.at === visit.start && v.customer?.id === visit.id);
	}

	/** Compare the selected order even if another visit cost the shift. */
	previous(kit: AssemblyVisit, previous?: Receipt) {
		if (previous && previous !== this.receipt)
			return previous.assembly?.visits.find(v => sameSubmission(v, kit));
	}

	/** Look back from the actual assignment. Keep the waiting order
	 * selected while the previous press finishes, then find it on the wire. */
	handoff(kit: AssemblyVisit, time: number, focus?: AssemblyWindow) {
		const reviewing = focus?.kit === kit && focus.from === time && focus.handoff;
		const a = reviewing || this.attempt;
		const prior = a && this.releases.get(a);
		if (!prior || !a) return;
		const who = prior.customer?.name ?? '#' + prior.key;
		const worker = this.films ? (prior.product === 'rendered' ? 'GPU' : 'Export') : 'Pod ' + (a.slot + 1);
		if (reviewing) {
			const stop = Math.min(a.start, a.retry ?? kit.outcome.at, kit.outcome.at);
			return {
				label: 'Cable ↗', name: 'Follow ' + kitLabel(kit) + ' from RabbitMQ',
				status: who + ' on ' + worker + ' · ' + (a.assigned - time) + ' ms left',
				window: this.inspect(kit, (a.assigned + stop) / 2),
			};
		}
		if (time < a.start) return;
		const before = Math.max(a.queued.at, prior.attempts.at(-1)!.start, a.assigned - 1);
		return {
			label: 'After ' + who, name: 'See ' + kitLabel(prior) + ' release ' + worker,
			window: { ...this.inspect(kit, before), handoff: a },
		};
	}

	/** Compare queue time only once this measurement has reached the
	 * order's own result. Work includes time lost on interrupted attempts. */
	timing(kit: AssemblyVisit, time: number, before?: AssemblyVisit) {
		if (time < kit.queued.at) return;
		const done = time >= kit.outcome.at;
		if (!done && time < kit.due) return;
		const { wait, wire, work } = jobTime(kit, time);
		const old = done && before ? jobTime(before, before.outcome.at) : undefined;
		if (!wire && !work && !old) return;
		const change = old && old.wait !== wait ? old.wait + '→' : '';
		const priorWork = old && old.work !== work && before?.outcome.stage === 'Result' && kit.outcome.stage === 'Result'
			? old.work + '→' : '';
		return 'Queue ' + change + wait + ' · Cable ' + wire + (kit.attempts[1] && kit.attempts[1].assigned <= time ? ' · Total work ' : ' · Work ') +
			priorWork + work + ' ms';
	}

	get item() {
		return this.films === this.kits.length ? 'film' : this.films ? 'order' : 'kit';
	}

	/** Before a second outage, the first outage is already in the past.
	 * A seek to the last live frame must keep the selected attempt. */
	interruption(time: number, reviewing?: Interruption) {
		if (this.current.outcome.stage === 'Discarded' && time >= this.current.outcome.at) return;
		if (this.current === reviewing?.order && time === reviewing.before) return reviewing;
		// A prior retry can explain a later order waiting for that rack.
		// Keep it out of the history of a different product on the app host.
		return this.interruptions.findLast(i => i.order === this.current && i.at <= time)
			?? (!this.pinned ? this.interruptions.find(i => i.at <= time && i.order.product === this.current.product) : undefined);
	}

	/** A batch can deliver several films on one tick. Honour a selection
	 * inside that batch without counting it as a new delivery on rewind. */
	get latestFilm() {
		const last = this.projected[this.screened - 1];
		return last && this.current.outcome.product === 'rendered' && this.current.outcome.at === last.outcome.at
			? this.current : last;
	}

	/** A crew can replay an earlier delivery. The live projection still
	 * follows arrivals, and a queued or rejected film is never playable. */
	get replayFilm() {
		const last = this.latestFilm;
		const selected = this.pinned?.outcome;
		if (last && selected?.product === 'rendered' && selected.stage === 'Result' &&
			selected.slip?.complete && selected.at <= last.outcome.at) return this.pinned;
		return last;
	}

	/** Rewind a delivered master to the last part of its actual return.
	 * The replay clock already accounts for compressed idle periods. */
	project(pace: ReplayPace): AssemblyWindow | undefined {
		const kit = this.replayFilm;
		if (!kit) return;
		const screen = pace.screenAt(kit.outcome.at);
		return { kit, title: kitLabel(kit),
			from: Math.max(kit.queued.at, pace.simulatedAt(screen - 450)),
			until: Math.min(this.receipt.duration, Math.ceil(pace.simulatedAt(screen + 950))) };
	}

	slot(pad: number, time: number) {
		if (!this.inspecting) return;
		const a = this.attempt;
		// A reserved worker may still hold the last crew's receipt.
		// Light the collars only once this carton reaches the bed.
		return a?.pad === pad && time >= a.start && time < a.end ? a.slot : undefined;
	}

	/** A tap on an individual carton follows its delivery. Turning the
	 * sorter itself cycles waiting jobs, including ones behind the lip. */
	sorter(time: number, id?: number) {
		const exact = id === undefined ? undefined : this.byId.get(id);
		if (exact) return this.inspect(exact, time);
		for (let i = 1; i <= this.kits.length; i++) {
			const v = this.neighbor(this.current, i);
			if (v.queued.at > time || settled(v, time)) continue;
			const a = v.attempts.findLast(a => a.assigned <= time);
			if (!a || (a.retry !== undefined && a.retry <= time)) return this.inspect(v, time);
		}
		const arrival = this.kits.find(v => v.queued.at > time) ?? this.kits[0];
		return this.inspect(arrival, arrival.queued.at);
	}

	neighbor(v: AssemblyVisit, step: number) {
		return this.kits[((this.order.get(v) ?? 0) + step + this.kits.length) % this.kits.length];
	}

	seek(time: number, stop?: Mark, followingRead = false) {
		const selected = this.owner(stop);
		// Other applications can share this host. Preserve the normal
		// packet inspector until an actual assembly visit is chosen.
		this.inspecting = !followingRead && (stop ? !!selected : !!this.pinned || !this.mixed || !!this.films);
		// During an ordinary run follow the oldest outstanding order. Once
		// the line is empty, hold the last real receipt until a new wave.
		const v = this.current = selected ?? this.pinned ??
			this.kits.find(k => k.queued.at <= time && !settled(k, time)) ??
			this.stops.findLast(k => k.outcome.at <= time) ?? this.kits[0];
		const a = v.attempts.findLast(attempt => attempt.assigned <= time);
		this.attempt = a && (a.retry === undefined || time < a.retry) &&
			(v.outcome.stage !== 'Discarded' || time < v.outcome.at) ? a : undefined;
		this.resultIndex = time >= v.outcome.at ? this.indices.get(v.outcome) : undefined;
		let lo = 0, hi = this.shipped.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (this.shipped[mid].outcome.at > time) hi = mid;
			else lo = mid + 1;
		}
		this.completed = lo;
		this.screened = this.projected.findLastIndex(v => v.outcome.at <= time) + 1;
		// Count the orders across every consumer of this broker. A reader
		// sharing the export host is not a worker, and a reserved worker
		// hasn't started service until the broker crossing completes.
		this.moving = this.working = 0;
		for (const kit of this.kits) {
			if (kit.queued.at > time || settled(kit, time)) continue;
			for (const a of kit.attempts) {
				if (a.assigned > time) break;
				if (time >= (a.retry ?? a.end)) continue;
				if (time < a.start) this.moving++;
				else this.working++;
				break;
			}
		}
	}

	watch(kit: AssemblyVisit, stopAtDeadline = false): AssemblyWindow {
		const until = stopAtDeadline ? Math.min(kit.due, kit.outcome.at) : kit.outcome.at;
		return {
			title: 'Watch ' + (kit.customer?.name ?? (kit.product === 'rendered' ? 'film #' : 'kit ') + kit.key),
			kit, from: kit.queued.at, until,
			index: until === kit.outcome.at ? this.indices.get(kit.outcome) : undefined,
		};
	}

	/** A paused inspection stays at the current clock unless a stage is requested. */
	inspect(kit: AssemblyVisit, at: number): AssemblyWindow {
		const time = Math.min(at, this.receipt.duration);
		return { kit, from: time, until: time, title: kitLabel(kit),
			index: time === kit.outcome.at ? this.indices.get(kit.outcome) : undefined };
	}

	note(time: number) {
		const v = this.current;
		if (!this.inspecting || time < v.queued.at) return;
		const label = kitLabel(v);
		if (settled(v, time) && v.outcome.stage === 'Discarded') return label + ' · delivery stopped';
		if (this.films && !settled(v, time) && this.attempt) {
			const target = v.product === 'rendered' ? 'GPU' : 'export';
			return label + (time < this.attempt.start ? ' → ' + target :
				' · ' + Math.max(0, Math.ceil(this.attempt.end - time)) + ' ms left');
		}
		if (v.product === 'rendered' && (!settled(v, time) || v.outcome.product === 'rendered')) {
			if (settled(v, time)) return label + ' · delivered ' + v.outcome.at + ' ms';
			return label + (v.attempts.some(a => a.retry !== undefined && a.retry <= time)
				? ' · requeued' : ' · in RabbitMQ');
		}
		if (settled(v, time)) return label + ' · ' + (!v.outcome.slip?.complete ? 'parts mismatch'
			: v.outcome.slip.late ? (v.outcome.at - v.due) + ' ms late' : 'shipped ' + v.outcome.at + ' ms');
		const a = this.attempt;
		if (!a) return label + ' · in RabbitMQ';
		if (time < a.start) return label + ' → Pod ' + (a.slot + 1);
		if (time >= Math.min(this.receipt.duration, v.due)) return label + ' · ' + Math.ceil(a.end - time) + ' ms left';
		return label + ' · Pod ' + (a.slot + 1) + ' · ' + a.units + (a.units === 1 ? ' slot' : ' slots');
	}

	/** Elapsed amounts on the replay cursor. Neither future service nor
	 * another Pod's progress is visible on this kit's strip. */
	detail(v: AssemblyVisit, time: number) {
		if (time < v.queued.at) return 'Arrives at ' + v.queued.at / 1000 + ' s';
		if (settled(v, time)) {
			if (v.outcome.stage === 'Discarded') return v.outcome.diagnosis?.summary ?? 'Delivery stopped';
			if (!v.outcome.slip?.complete) return 'Returned the wrong parts';
			const delta = v.outcome.at - v.due;
			return 'Shipped ' + v.outcome.at + ' ms · ' + (delta > 0 ? delta + ' ms late' : 'on time');
		}
		const a = this.attempt;
		const wait = Math.round(time - (v.attempts.findLast(a => a.retry !== undefined && a.retry <= time)?.retry ?? v.queued.at));
		const active = time >= this.receipt.duration ? 'At close' : time >= v.due ? 'Due' : '';
		const prefix = active ? active + ' · ' : '';
		if (!a) return prefix + 'Queued ' + wait + ' ms';
		const pod = this.films ? (v.product === 'rendered' ? 'GPU' : 'Export') : 'Pod ' + (a.slot + 1);
		if (time < a.start) return prefix + 'RabbitMQ → ' + pod;
		const delayed = !active && a.assigned > a.queued.at ? (a.assigned - a.queued.at) + ' ms wait · ' : '';
		return prefix + delayed + pod + ' · ' + Math.max(0, Math.ceil(a.end - time)) + ' ms left';
	}
}
