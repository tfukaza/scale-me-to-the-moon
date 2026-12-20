import type { Trace } from './workload';

/** How often an event log hands its pending views on, in simulated ms. */
export const flushMs = 1000;

interface Pending {
	count: number;
	oldest: number;
	readonly keys: Set<number>;
	flushing: boolean;
}

/**
 * The view counting of a floor: the views each event log holds until its next batch. Times are simulated ms.
 */
export class ViewCounts {
	private readonly pending = new Map<string, Pending>();
	/** Batches on their way to a store: when the oldest view each carries arrived at its log. */
	private readonly carried = new Map<number, number>();

	constructor(readonly allocate: () => number) {}

	/** Holds one view of `key` at event log `log`. Returns true when the log must schedule its next batch. */
	append(log: string, key: number, at: number) {
		let pending = this.pending.get(log);
		if (!pending) this.pending.set(log, pending = { count: 0, oldest: at, keys: new Set(), flushing: false });
		if (!pending.count) pending.oldest = at;
		pending.count++;
		pending.keys.add(key);
		if (pending.flushing) return false;
		return pending.flushing = true;
	}

	/** Hands over every view `log` holds, with the time the oldest arrived and how many videos they touch. */
	take(log: string) {
		const pending = this.pending.get(log);
		if (!pending?.count) return;
		const batch = { id: this.allocate(), count: pending.count, oldest: pending.oldest, videos: pending.keys.size };
		this.carried.set(batch.id, batch.oldest);
		pending.count = 0;
		pending.keys.clear();
		pending.flushing = false;
		return batch;
	}

	/** The store counted batch `t`, or the batch was lost on its way: either way nothing carries its views any more. */
	counted(t: Trace) { this.carried.delete(t.id); }

	/** How long the oldest view not yet counted has waited at `at`, in a log or in a batch on its way. 0 when none waits. */
	lag(at: number) {
		let oldest = at;
		for (const p of this.pending.values()) if (p.count && p.oldest < oldest) oldest = p.oldest;
		for (const since of this.carried.values()) if (since < oldest) oldest = since;
		return at - oldest;
	}

	/** Views `log` holds that no batch has carried yet. */
	held(log: string) { return this.pending.get(log)?.count ?? 0; }

	/** What each log holds and which rows are locked at `at`, as plain data for a checkpoint. */
	save() {
		return {
			pending: [...this.pending].map(([log, p]) => ({ log, count: p.count, oldest: p.oldest, keys: [...p.keys], flushing: p.flushing })),
			carried: [...this.carried],
		};
	}
	restore(saved?: ReturnType<ViewCounts['save']>) {
		this.pending.clear();
		for (const p of saved?.pending ?? [])
			this.pending.set(p.log, { count: p.count, oldest: p.oldest, keys: new Set(p.keys), flushing: p.flushing });
		this.carried.clear();
		for (const [id, since] of saved?.carried ?? []) this.carried.set(id, since);
	}
}
