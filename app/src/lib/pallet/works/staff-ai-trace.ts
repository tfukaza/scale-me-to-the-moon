import type { PlayableModel } from '../../game/model-run';
import { trafficRetentionMs } from '../../game/traffic';
import type { Target } from '../../campaign/runtime';
import { inspectOrder, type Piece, type RequestSlip } from '../../game/resources/order';
import type { Fitted, Mark, Receipt } from './types';

/** A signed result closes the order at the crew or in storage. Work in
 * progress and status checks have contents but no packing verdict. */
export class Dock {
	private readonly marks: Mark[] = [];
	private readonly samples = new Map<string, { mark: Mark; value: number }>();
	private readonly delivered = new Set<number>();
	private correct = 0;
	private readonly slips = new Map<number, RequestSlip>();
	constructor(readonly duration: number) {}
	mark(m: Mark) {
		this.marks.push(m);
		return m;
	}
	offer(key: number, request: RequestSlip, text: string) {
		this.slips.set(key, request);
		this.mark({
			at: request.at,
			key,
			pad: 0,
			op: request.operation === 'Read' ? 'read' : 'write',
			request,
			order: request.order,
			stage: 'Incoming',
			text,
		});
	}
	request(key: number) {
		return this.slips.get(key)!;
	}
	sample(metric: string, mark: Mark, value = 1) {
		const old = this.samples.get(metric);
		if (!old || value > old.value) this.samples.set(metric, { mark, value });
	}
	ship(
		key: number,
		at: number,
		from: number,
		want: readonly Piece[],
		actual: readonly Piece[],
		text: string,
		endpoint: 'Result' | 'Refused' | 'Held' | { storeAt: number } = 'Result',
	) {
		const request = this.request(key);
		const result = inspectOrder(want, actual);
		// An unfinished order at close has a verdict but makes no trip to the client.
		const held = endpoint === 'Held';
		const store = typeof endpoint === 'object';
		const mark = this.mark({
			at,
			pad: held ? from : store ? endpoint.storeAt : 0,
			from: held ? undefined : from,
			key,
			request,
			stage: store ? 'Stored' : endpoint,
			op: held ? 'wait' : store ? 'write' : result.slip.complete ? 'reply' : 'drop',
			until: held ? at : undefined,
			...result,
			text,
		});
		this.delivered.add(key);
		if (result.slip.complete) this.correct++;
		else this.sample('Correct outcomes', mark);
		this.sample('Latency p95 (ms)', mark, at - request.at);
		return mark;
	}
	pending(close: (key: number) => void) {
		for (const key of this.slips.keys()) if (!this.delivered.has(key)) close(key);
	}
	report(
		goals: readonly Target[],
		metrics: Readonly<Record<string, number>>,
		fitted: Fitted[],
		highlight: string,
		note: string,
	): Receipt {
		const marks = this.marks.sort((a, b) => a.at - b.at);
		const checks = goals.map(({ metric, threshold, maximum }) => {
			const focus = this.samples.get(metric)?.mark;
			return {
				name: metric,
				// A finished workflow with the wrong contents still owes a delivery.
				value: metric === 'Correct outcomes' ? Math.min(metrics[metric], this.correct) : metrics[metric],
				target: threshold,
				max: maximum,
				focus: focus ? marks.indexOf(focus) : undefined,
			};
		});
		const box = this.samples.get(highlight)?.mark ?? marks.find((m) => m.slip);
		return {
			duration: this.duration,
			marks,
			checks,
			fitted,
			stops: marks.flatMap((m, i) => (m.order ? [i] : [])),
			review: box ? { box, note } : undefined,
		};
	}
}

/** Associate a broker submission or a durable write with the packet
 * that reached it. Parallel checks share one incoming submission. */
export class PlatformTransfers {
	private readonly submissions = new Map<number, Mark>();
	private readonly commits = new Map<string, Mark>();

	constructor(private readonly dock: Dock) {}

	submission(key: number, mark: Mark) {
		if (!this.submissions.has(key)) this.submissions.set(key, mark);
	}

	commit(mark: Mark) {
		this.commits.set(mark.key + '/' + mark.at, mark);
	}

	observe(
		run: PlayableModel, api: string, sql: string,
		workers: readonly { id: string }[], queues: readonly { id: string }[], storage: Mark[],
	) {
		const { duration } = this.dock;
		// Traffic recycles its entries. Copy the crossings while they are live.
		// SQL can queue simultaneous arrivals, so match each packet to its own
		// reservation and keep the ledger entry at the measured commit time.
		const traffic = run.floor?.().traffic;
		const senders = new Set(workers.map((w) => w.id));
		const writes = new Map<number, { departed: number; arrived: number }>();
		for (let start = 0; start < duration; start += trafficRetentionMs) {
			const end = Math.min(duration, start + trafficRetentionMs);
			run.advanceTo(end);
			if (!traffic) continue;
			for (const leg of traffic.legs) {
				if (leg.t1 < start || leg.t1 >= end || leg.reply || leg.lost) continue;
				if (leg.from === api && typeof leg.key === 'number') {
					const mark = this.submissions.get(leg.key);
					if (mark && mark.at === leg.t1 && queues[mark.lane ?? 0].id === leg.to)
						Object.assign(mark, { from: 1, departed: leg.t0, arrived: leg.t1 });
				} else if (leg.to === sql && senders.has(leg.from))
					writes.set(leg.id, { departed: leg.t0, arrived: leg.t1 });
			}
			for (const stay of traffic.stays) {
				if (stay.node !== sql || typeof stay.key !== 'number' || (stay.end >= end && end < duration)) continue;
				const input = writes.get(stay.id);
				if (!input) continue;
				writes.delete(stay.id);
				const mark = this.commits.get(stay.key + '/' + stay.end);
				if (mark) Object.assign(mark, { from: 3, ...input });
				// A tool checkpoint or a write after a failed run still crosses
				// the cable without issuing another customer receipt.
				else storage.push({
					key: stay.key, at: stay.start, until: stay.end, pad: 4, from: 3, ...input,
					op: 'work', text: 'PostgreSQL · ' + this.dock.request(stay.key).address,
				});
			}
		}
	}
}
