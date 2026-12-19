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
		return this.mark({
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
		if (!held) this.sample('Latency p95 (ms)', mark, at - request.at);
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
