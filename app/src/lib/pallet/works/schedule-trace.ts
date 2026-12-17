import { day, type portfolio } from '../../game/resources/portfolio';
import type { Fitted, Mark, Pad } from './types';
import type { ReplayPace } from './replay-pace';

export interface ScheduleEntry {
	readonly at: number;
	/** Ready hosts, closed daily charge, or cumulative worker orders. */
	readonly value: number;
	/** Outstanding provision requests. These are not queued customer jobs. */
	readonly waiting?: number;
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
		let ready = 0, starting = 0;
		for (const host of fleet.hosts) {
			if (host.phase === 'ready') ready++;
			if (host.phase === 'starting') starting++;
		}
		const last = this.rentals.at(-1);
		if (last?.value !== ready || last.waiting !== starting)
			this.rentals.push({ at, value: ready, waiting: starting });

		// A signed order is a ticket, not delivered hardware. Ownership
		// changes at the opening of the reported day, charges at its close.
		if (fleet.ledger.purchase && !this.depot.length)
			this.depot.push({ at, value: 0, waiting: fleet.p.buy });
		if (fleet.history.length === this.charges.length) return;
		const row = fleet.history.at(-1)!;
		if (row.owned && this.depot.at(-1)?.value !== row.owned)
			this.depot.push({ at: (row.day - 1) * day, value: row.owned });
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
	current?: ScheduleEntry;
	previous?: ScheduleEntry;
	age = Infinity;

	constructor(schedule: Schedule, private readonly pace: ReplayPace) {
		this.kind = schedule.kind;
		this.every = schedule.every;
		this.entries = schedule.entries;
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

	seek(now: number) {
		while (this.cursor >= 0 && this.entries[this.cursor].at > now) this.cursor--;
		while (this.cursor + 1 < this.entries.length && this.entries[this.cursor + 1].at <= now) this.cursor++;
		this.current = this.entries[this.cursor];
		this.previous = this.entries[this.cursor - 1];
		this.age = this.current ? this.pace.screenAt(now) - this.pace.screenAt(this.current.at) : Infinity;
	}
}
