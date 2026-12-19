import { FiniteRun } from '../../game/engine/finite-run';
import { CacheService } from '../../game/resources/cache';
import { Reservations } from '../../game/resources/reservations';
import type { Mark, Receipt } from './types';
export type Goal = readonly [metric: string, name: string, target: number, maximum?: boolean, unit?: string];

/** One short measurement. The simulation owns time and reservations. Receipt marks are a read-only sample. */
export class Trial {
	readonly lanes = new Reservations<number>();
	private readonly memory = new CacheService();
	readonly marks: Mark[] = [];
	readonly metrics = new Map<string, number>();
	private readonly run: FiniteRun;
	private readonly samples = new Map<string, Mark>();

	constructor(seed: number) {
		this.run = new FiniteRun(seed);
	}

	get now() {
		return this.run.engine.now;
	}
	at(at: number, perform: () => void, phase: 'delivery' | 'sample' = 'delivery') {
		this.run.schedule(at, perform, phase);
	}
	/** Join the FIFO on arrival. Observe state at service start, after any
	 * delivery (including a preceding commit) at that same instant. */
	service(pad: number, arrival: number, work: number, serve: (begin: number, done: number) => void) {
		this.at(arrival, () => {
			const begin = this.lanes.reserve(pad, this.now, work);
			this.at(begin, () => serve(begin, begin + work), 'sample');
		});
	}
	/** Arrive on the records board's one Redis port. A miss releases the
	 * port while storage serves it. A mutation is visible only at commit. */
	cacheVisit(key: number, op: 'lookup' | 'fill' | 'purge', serve: (end: number, source?: number) => Mark) {
		const slot = this.memory.reserve(this.now);
		const queued = slot.start > this.now;
		const from = op === 'lookup' ? 1 : 2;
		if (queued) {
			const wait = this.mark(this.now, 3, 'wait', key, 'Waiting for Redis', from, slot.start);
			wait.waitingFor = op === 'fill' ? 'write' : 'read';
		}
		this.at(
			op === 'lookup' ? slot.start : slot.end,
			() => {
				const mark = serve(slot.end, queued ? undefined : from);
				mark.cacheWork = slot;
				if (op !== 'lookup') mark.arrived = slot.start;
			},
			op === 'lookup' ? 'sample' : 'delivery',
		);
	}
	mark(
		at: number,
		pad: number,
		op: Mark['op'],
		key: number,
		text: string,
		from?: number,
		until?: number,
		version?: number,
	) {
		this.run.include(Math.max(at, until ?? 0));
		const mark: Mark = { at, pad, op, key, text, from, until, version };
		this.marks.push(mark);
		return mark;
	}
	/** Sample one explanatory event per metric, independent of the goal's thresholds. */
	sample(metric: string, mark: Mark) {
		if (!this.samples.has(metric)) this.samples.set(metric, mark);
	}
	count(field: string, n = 1) {
		this.metrics.set(field, (this.metrics.get(field) ?? 0) + n);
	}
	max(field: string, n: number, observed?: Mark) {
		const prior = this.metrics.get(field);
		this.metrics.set(field, Math.max(prior ?? 0, n));
		if (observed && (prior === undefined || n > prior)) this.samples.set(field, observed);
	}
	finish(goals: readonly Goal[], minimum: number): Receipt {
		this.run.finish(minimum);
		return {
			duration: this.now,
			marks: this.marks.sort((a, b) => a.at - b.at),
			checks: goals.map(([metric, name, target, max, unit]) => ({
				name,
				value: this.metrics.get(metric) ?? 0,
				...(this.samples.has(metric) && { focus: this.marks.indexOf(this.samples.get(metric)!) }),
				target,
				max,
				unit,
			})),
		};
	}
}
