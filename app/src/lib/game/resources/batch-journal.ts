interface Posting {
	readonly id: number;
	readonly sent: number;
	readonly at: number;
	readonly count: number;
	readonly total: number;
	/** Number of consecutive entries counted from the start of the log. */
	readonly through: number;
}

/** Optional journal for one log in a finite run. A single append time per
 * entry, one posting per committed batch. ACKs and sampled traces are
 * independent of both. No recording cost for an unobserved stream. */
export class BatchJournal {
	private readonly arrivals: number[] = [];
	private readonly sentThrough = new Map<number, number>();
	private readonly committed = new Map<number, number>();
	readonly postings: Posting[] = [];

	constructor(readonly source: string | undefined, readonly counter: boolean) {}

	append(source: string, at: number) {
		if (source === this.source) this.arrivals.push(at);
	}

	/** A flush takes all outstanding entries. Capture the boundary even
	 * when the next append shares this timestamp or a batch never commits. */
	dispatch(id: number) {
		this.sentThrough.set(id, this.arrivals.length);
	}

	commit(source: string | undefined, id: number, sent: number, at: number, count: number) {
		if (!source || source !== this.source) return;
		const end = this.sentThrough.get(id);
		if (end === undefined) return;
		this.sentThrough.delete(id);
		// Later batches may overtake a slow or failed one. Count their
		// commits immediately, but keep the oldest gap for the age reading.
		const prior = this.postings.at(-1);
		let through = prior?.through ?? 0;
		const first = end - count;
		if (count <= 0 || first < through || this.committed.has(first)) return;
		const total = (prior?.total ?? 0) + count;
		this.committed.set(first, end);
		while (this.committed.has(through)) {
			const next = this.committed.get(through)!;
			this.committed.delete(through);
			through = next;
		}
		this.postings.push({ id, sent, at, count, total, through });
	}

	get firstEntry(): number | undefined { return this.arrivals[0]; }

	private logged(now: number) {
		let left = 0, right = this.arrivals.length;
		while (left < right) {
			const mid = (left + right) >>> 1;
			if (this.arrivals[mid] <= now) left = mid + 1;
			else right = mid;
		}
		return left;
	}

	/** Each seek is independent, including seeks back across a batch. */
	at(now: number) {
		const logged = this.logged(now);
		let left = 0, right = this.postings.length;
		while (left < right) {
			const mid = (left + right) >>> 1;
			if (this.postings[mid].at <= now) left = mid + 1;
			else right = mid;
		}
		const last = this.postings[left - 1];
		const counted = last?.total ?? 0;
		const pending = logged - counted;
		const oldestPendingMs = pending ? now - this.arrivals[last?.through ?? 0] : undefined;
		const next = this.postings[left];
		const stroke = next && next.sent <= now ? (now - next.sent) / (next.at - next.sent) : undefined;
		return { logged, counted, pending, oldestPendingMs, stroke, processing: stroke === undefined ? 0 : next.count, counter: this.counter, connected: !!this.source };
	}
}
