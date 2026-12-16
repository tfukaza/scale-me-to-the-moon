import type { Trace } from '../../factory/workload';
import type { TrafficStay, TrafficView } from '../../game/traffic';

interface Interval {
	start: number;
	end: number;
}
export interface Activity {
	app?: Interval;
	broker?: Interval;
	encoder?: Interval;
	object?: Interval;
}

// Traffic recycles stays. Keep just the observed intervals for the selected examples.
function interval(stay?: TrafficStay): Interval | undefined {
	if (stay && !stay.rejected && !stay.lost) return { start: stay.start, end: stay.end };
}

export class ArchiveActivity {
	private readonly seen = new WeakMap<Trace, Activity>();
	private readonly finished = new Set<number>();
	constructor(
		private readonly traffic?: TrafficView,
		private readonly encoder?: string,
	) {}

	observe(t: Trace) {
		if (!this.traffic) return;
		if (t.op === 'store') this.finished.add(t.id);
		const visits: Activity = {};
		for (const { kind, node } of t.steps) {
			if (kind !== 'app' && kind !== 'broker' && kind !== 'encoder' && kind !== 'object') continue;
			const stay = this.traffic.stays.findLast((s) => s.id === t.id && s.node === node);
			visits[kind] = interval(stay);
		}
		this.seen.set(t, visits);
	}

	get(t: Trace): Activity {
		return this.seen.get(t) ?? {};
	}

	// The worker allocates a new trace id on pickup, before the store trace
	// can be observed. Match open worker stays in dispatch order to the
	// earliest outstanding admission of that key on this single FIFO.
	close(outstanding: Iterable<Trace>) {
		const jobs = Array.from(outstanding).sort(
			(a, b) => (this.get(a).broker?.end ?? a.start) - (this.get(b).broker?.end ?? b.start),
		);
		let encoding = 0,
			storing = 0;
		if (this.traffic && this.encoder) {
			const { stays, now } = this.traffic;
			for (const stay of stays) {
				if (stay.node !== this.encoder || this.finished.has(stay.id) || stay.lost || stay.rejected) continue;
				const t = jobs.find((t) => t.key === stay.key && !this.get(t).encoder);
				if (!t) continue;
				const activity = this.get(t);
				activity.encoder = interval(stay);
				if (stay.end > now) encoding++;
				else {
					storing++;
					activity.object = interval(stays.findLast((s) => s.id === stay.id && s.node !== this.encoder));
				}
			}
		}
		return { jobs, encoding, storing, queued: jobs.length - encoding - storing };
	}
}
