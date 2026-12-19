import type { BatchJournal } from '../game/resources/batch-journal';
import type { RequestClass, Trace } from './workload';

/** Default rolling window for workloads without a finite offer count. */
export const classSampleCap = 4096;

interface ClassTally {
	readonly spec: RequestClass;
	completed: number;
	failed: number;
	/** Replies within the class's promised time. */
	onTime: number;
	/** Reply times of successful requests. */
	readonly samples: number[];
	next: number;
	/** Sorted copy of `samples`, rebuilt only when a percentile is asked for after new replies. */
	sorted: number[];
	sortedAt: number;
	/** The slowest or first failed reply, for the evidence. */
	worst?: Trace;
	/** Jobs of this class finished and stored, those stored by the class's `dueBy`, and when the last one was stored (ms). */
	stored: number;
	byDue: number;
	lastStored: number;
}

/**
 * What each request class of a run got: how many replied, how fast, and how many failed. It also totals the
 * megabytes object storage sent out, which a provider bills as egress. The engine reports every finished trace
 * here; the floor and the grading read the figures.
 */
export class ClassStats {
	private readonly tallies = new Map<string, ClassTally>();
	/** Megabytes object storage sent to customers. Copies served by a CDN are not counted. */
	egressMB = 0;
	/** Uploads whose video is stored and ready to play, and those whose transcode or storing failed after a receipt. */
	ready = 0;
	lostAfterReceipt = 0;
	/** Views added to a counter, and the delay from each view until it was counted. */
	viewsCounted = 0;
	private longestCountMs = NaN;
	/** Milliseconds from each upload's start until its video was ready. */
	private readonly readySamples: number[] = [];
	private readyNext = 0;
	private readySorted: number[] = [];
	private readySortedAt = -1;

	constructor(classes: readonly RequestClass[], private readonly sampleCap = classSampleCap) {
		for (const spec of classes)
			this.tallies.set(spec.id, { spec, completed: 0, failed: 0, onTime: 0, samples: [], next: 0, sorted: [], sortedAt: -1,
				stored: 0, byDue: 0, lastStored: 0 });
	}

	observe(t: Trace) {
		if (t.op === 'count') {
			// A batch from an event log: its oldest view waited longest to be counted.
			if (t.ok) this.counted(t.batch ?? 0, (t.finishedAt ?? t.start + t.ms) - (t.origin ?? t.start));
			return;
		}
		if (t.op === 'store') {
			// A transcode finished after its upload had its receipt: the video is ready once it is stored.
			if (t.ok) this.readyAt(t.ms + t.start - (t.origin ?? t.start));
			else this.lostAfterReceipt++;
			const job = t.ok && t.cls !== undefined ? this.tallies.get(t.cls) : undefined;
			if (job) {
				const done = t.start + t.ms;
				job.stored++;
				if (job.spec.dueBy !== undefined && done <= job.spec.dueBy * 1000) job.byDue++;
				if (done > job.lastStored) job.lastStored = done;
			}
			return;
		}
		const tally = t.cls === undefined ? undefined : this.tallies.get(t.cls);
		if (!tally) return;
		tally.completed++;
		if (!t.ok) {
			tally.failed++;
			if (!tally.worst || tally.worst.ok) tally.worst = t;
			return;
		}
		if (t.ms <= tally.spec.promiseMs) tally.onTime++;
		if (tally.samples.length < this.sampleCap) tally.samples.push(t.ms);
		else tally.samples[tally.next] = t.ms;
		tally.next = (tally.next + 1) % this.sampleCap;
		if (!tally.worst || (tally.worst.ok && t.ms > tally.worst.ms)) tally.worst = t;
		// An upload stored without a queue was transcoded on the spot: it is ready when it replies.
		if (t.op === 'upload' && t.steps.some(step => step.kind === 'object')) this.readyAt(t.ms);
		// A view counted in the request itself, by an increment in the database.
		if (t.op === 'view' && t.steps.some(step => step.kind === 'primary'))
			this.counted(1, t.finishedAt === undefined ? t.ms : t.finishedAt - t.start);
		if (t.op === 'segment' || t.op === 'page') {
			for (const step of t.steps) if (step.kind === 'object') { this.egressMB += t.sizeMB ?? 0; break; }
		}
	}

	/** The `p`th percentile reply time of class `id`'s successful requests, in ms, or 0 before any replied. */
	percentile(id: string, p: number) {
		const tally = this.tallies.get(id);
		if (!tally?.samples.length) return 0;
		if (tally.sortedAt !== tally.completed) {
			tally.sorted = tally.samples.slice().sort((a, b) => a - b);
			tally.sortedAt = tally.completed;
		}
		const sorted = tally.sorted;
		return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p / 100) - 1)];
	}

	private counted(views: number, delay: number) {
		if (views <= 0) return;
		this.viewsCounted += views;
		if (Number.isNaN(this.longestCountMs) || delay > this.longestCountMs) this.longestCountMs = delay;
	}

	/** A pending entry has waited at least its current age. With no
	 * confirmed counts there is still no successful observation. */
	worstCountDelay(now: number, logs: Iterable<BatchJournal>) {
		let delay = this.longestCountMs;
		if (!Number.isFinite(delay)) return delay;
		for (const log of logs) delay = Math.max(delay, log.at(now).oldestPendingMs ?? 0);
		return delay;
	}

	private readyAt(ms: number) {
		this.ready++;
		if (this.readySamples.length < this.sampleCap) this.readySamples.push(ms);
		else this.readySamples[this.readyNext] = ms;
		this.readyNext = (this.readyNext + 1) % this.sampleCap;
	}

	/** The `p`th percentile of the time until an upload's video was ready to play, in ms, or 0 before any was. */
	readyPercentile(p: number) {
		if (!this.readySamples.length) return 0;
		if (this.readySortedAt !== this.ready) {
			this.readySorted = this.readySamples.slice().sort((a, b) => a - b);
			this.readySortedAt = this.ready;
		}
		return this.readySorted[Math.min(this.readySorted.length - 1, Math.ceil(this.readySorted.length * p / 100) - 1)];
	}

	completed(id: string) { return this.tallies.get(id)?.completed ?? 0; }
	failed(id: string) { return this.tallies.get(id)?.failed ?? 0; }
	onTime(id: string) { return this.tallies.get(id)?.onTime ?? 0; }
	worst(id: string) { return this.tallies.get(id)?.worst; }
	/** Jobs of class `id` stored, stored by the class's deadline, and the time the last was stored (ms, 0 before any). */
	stored(id: string) { return this.tallies.get(id)?.stored ?? 0; }
	storedByDue(id: string) { return this.tallies.get(id)?.byDue ?? 0; }
	lastStored(id: string) { return this.tallies.get(id)?.lastStored ?? 0; }

	/** Failed requests across every class, as a share of those that finished, in percent. */
	failedShare() {
		let done = 0, failed = 0;
		for (const tally of this.tallies.values()) { done += tally.completed; failed += tally.failed; }
		return done ? 100 * failed / done : 0;
	}
}

/** What a provider charges per gigabyte sent out of object storage, in dollars. */
export const egressPerGB = 0.05;

/**
 * Egress in dollars per hour at the rate a run of `seconds` sent `megabytes`: the bill the level adds to the
 * machines' lease when files are served straight from storage.
 */
export function egressHourly(megabytes: number, seconds: number) {
	if (!(seconds > 0)) return 0;
	return Math.round(100 * megabytes / seconds * 3600 / 1024 * egressPerGB) / 100;
}
