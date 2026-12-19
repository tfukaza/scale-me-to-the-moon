import { day, type portfolio } from '../../game/resources/portfolio';
import type { Fitted, Mark, Pad } from './types';
import type { ReplayPace } from './replay-pace';

export interface ScheduleEntry {
	readonly at: number;
	/** Ready hosts, closed daily charge, or cumulative worker orders. */
	readonly value: number;
	/** Outstanding provision requests. These are not queued customer jobs. */
	readonly waiting?: number;
	/** Purchased capacity temporarily unavailable. */
	readonly offline?: number;
	/** Draining or stopping rentals, still billed but unable to serve. */
	readonly cooling?: number;
}

export interface Schedule {
	readonly kind: 'rentals' | 'billing' | 'depot' | 'controller' | 'source';
	/** Seconds between worker orders. Zero keeps a worker resident. */
	readonly every?: number;
	readonly entries: readonly ScheduleEntry[];
}

type Fleet = ReturnType<typeof portfolio>['fleets'][number];

/** Keep hourly host transitions. A daily high-water mark cannot tell the
 * painter whether a boot is still blocking the request at this instant. */
export class CalendarJournal {
	private readonly rentals: ScheduleEntry[] = [];
	private readonly depot: ScheduleEntry[] = [];
	private readonly charges: ScheduleEntry[] = [];

	record(at: number, fleet: Fleet) {
		const { ready, owned, starting, offline, cooling } = fleet.available;
		const rentals = ready - owned;
		const last = this.rentals.at(-1);
		if (last?.value !== rentals || last.waiting !== starting || last.cooling !== cooling)
			this.rentals.push({ at, value: rentals, waiting: starting, cooling });

		// Delivery, outage and recovery use the same hourly cursor as rentals.
		// The daily statement includes hardware even while it is unavailable.
		if (fleet.ledger.purchase) {
			const waiting = owned + offline ? 0 : fleet.p.buy;
			const hardware = this.depot.at(-1);
			if (hardware?.value !== owned || hardware.waiting !== waiting || hardware.offline !== offline)
				this.depot.push({ at, value: owned, waiting, offline });
		}
		if (fleet.history.length === this.charges.length) return;
		const row = fleet.history.at(-1)!;
		this.charges.push({ at: row.day * day, value: row.cost });
	}

	fittings(pads: readonly Pad[]): Fitted[] {
		const fitted = pads.map((): Fitted => ({}));
		fitted[2].schedule = { kind: 'rentals', entries: this.rentals };
		fitted[3].schedule = { kind: 'billing', entries: this.charges };
		if (pads[4]?.kind === 'replica') fitted[4].schedule = { kind: 'depot', entries: this.depot };
		return fitted;
	}
}

/** A timer can issue a read directly, or issue a finite Pod to pick up
 * work elsewhere. A Deployment and a parked timer issue no timed slips. */
export class ScheduleTrace {
	private cursor = -1;
	readonly kind: Schedule['kind'];
	readonly every?: number;
	private readonly entries: Schedule['entries'];
	/** Ordered releases for the spring timer. A placement, retry of a
	 * pending reservation or change in free slots does not fire it. */
	private readonly releases?: Schedule['entries'];
	private readonly dial = { turn: -1, age: Infinity };
	current?: ScheduleEntry;
	previous?: ScheduleEntry;
	age = Infinity;

	constructor(schedule: Schedule, private readonly pace: ReplayPace) {
		this.kind = schedule.kind;
		this.every = schedule.every;
		this.entries = schedule.entries;
		if (this.kind === 'source') this.releases = this.entries;
		else if (this.kind === 'controller' && this.every)
			this.releases = this.entries.filter((entry, i, all) => entry.value > (all[i - 1]?.value ?? 0));
	}

	/** Sample the hand, order reader and pointer target at the same
	 * cursor. A delayed first release winds only the remaining fraction
	 * of a turn. The hand rests after the last confirmed release. */
	timerAt(now: number): Readonly<{ turn: number; age: number }> {
		const sends = this.releases;
		if (!sends?.length) return this.dial;
		let lo = 0, hi = sends.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (sends[mid].at <= now) lo = mid + 1;
			else hi = mid;
		}
		const last = lo ? sends[lo - 1].at : 0;
		this.dial.age = lo ? this.pace.screenAt(now) - this.pace.screenAt(last) : Infinity;
		if (lo === sends.length) this.dial.turn = 0;
		else {
			const due = sends[lo].at;
			const period = lo || sends.length === 1 ? due - last : sends[1].at - due;
			this.dial.turn = 1 - (due - now) / Math.max(due - last, period);
		}
		return this.dial;
	}

	static from(fitted: Fitted, marks: readonly Mark[], pace: ReplayPace) {
		if (fitted.schedule) return new ScheduleTrace(fitted.schedule, pace);
		if (fitted.dispatches) {
			const entries = fitted.dispatches.map(i => {
				const m = marks[i];
				return { at: m.at, value: m.request!.order.actual.length };
			});
			return new ScheduleTrace({ kind: 'source', entries }, pace);
		}
	}

	seek(now: number, slowdown = 1) {
		while (this.cursor >= 0 && this.entries[this.cursor].at > now) this.cursor--;
		while (this.cursor + 1 < this.entries.length && this.entries[this.cursor + 1].at <= now) this.cursor++;
		this.current = this.entries[this.cursor];
		this.previous = this.entries[this.cursor - 1];
		this.age = this.current ? (this.pace.screenAt(now) - this.pace.screenAt(this.current.at)) * slowdown : Infinity;
	}
}
