import { Engine } from '../../game/engine/engine';
import { CacheService } from '../../game/resources/cache';
import { Reservations } from '../../game/resources/reservations';
import type { Mark, Receipt } from './types';
import { fit, socket as mount, type Port as Pin } from './fitting';
import { inspectOrder, piece, referenceWell, type Piece } from '../../game/resources/order';
export { deck as pads } from './fitting';

/** The application reads machine settings, never card titles, pad names or chapter IDs. */
export interface Wiring {
	index: boolean;
	copy: boolean;
	pickup?: boolean;
	columns?: readonly number[];
	shape: 'fixed' | 'linked' | 'wide' | 'nested' | 'document';
	secondary: 'later' | 'together';
	key: 'id' | 'group' | 'month';
	sorted: boolean;
	extend: boolean;
	joined: boolean;
	intersect: boolean;
	probe?: 'none' | 'first' | 'second' | 'both';
	walk: 'scan' | 'index' | 'adjacency';
	hops: number;
	cap: number;
	atomic: boolean;
	archive: 'shared' | 'separate';
	graph: 'shared' | 'separate';
	resume: boolean;
	retention: number;
	dedup: boolean;
	lock: 'all' | 'key' | 'actor' | 'request';
	commit: boolean;
	clock: boolean;
	token: boolean;
	cache: boolean;
	invalidate: boolean;
	match: boolean;
	second: boolean;
	public: boolean;
	allowed: 'any' | 'account' | 'assigned' | 'deny';
	edit: 'any' | 'owner' | 'deny';
	rate: number;
}

export type Port = Pin<Wiring>;
export const socket = mount<Wiring>();
export { valueMs } from '../../game/resources/storage-access';

/** A template repeats the foreign keys in its declared order. */
export type Tags = readonly [number, ...number[]];
export function tagAt(tags: Tags, id: number) {
	return tags[id % tags.length];
}

/** A reference is a valid stored field. Only the assembled delivery is
 * compared to the customer's full manifest. */
export function storedRow(
	id: number,
	fields: Piece[],
	tank: number,
	owner: number,
	embedded: number,
	linked = false,
): NonNullable<Mark['input']> {
	const parts = linked ? [] : [...fields];
	if (embedded) parts.push(piece(tank, owner, embedded));
	const order = inspectOrder(parts, parts).order;
	if (linked) order.wells.unshift(referenceWell({ key: id }));
	if (!embedded) order.wells.push(referenceWell({ part: tank, key: owner }));
	return {
		label: 'Stored row',
		text:
			'Kit ' +
			id +
			' · ' +
			(linked ? 'Pair in linked row · ' : '') +
			(embedded ? 'Embedded tank ' + owner + ' v' + embedded : 'Tank tag ' + owner),
		order,
	};
}

export function wiring(ports: readonly Port[], pins: readonly number[], installed?: Partial<Wiring>) {
	const config: Wiring = {
		index: false,
		copy: true,
		shape: 'nested',
		secondary: 'together',
		key: 'group',
		sorted: true,
		extend: true,
		joined: false,
		intersect: false,
		walk: 'adjacency',
		hops: 2,
		cap: 8,
		atomic: true,
		archive: 'shared',
		graph: 'shared',
		resume: false,
		retention: 8000,
		dedup: false,
		lock: 'request',
		commit: true,
		clock: true,
		token: true,
		cache: false,
		invalidate: false,
		match: true,
		second: true,
		public: true,
		allowed: 'assigned',
		edit: 'owner',
		rate: Infinity,
		...installed,
	};
	return fit(config, ports, pins);
}

export type Goal = readonly [metric: string, name: string, target: number, maximum?: boolean, unit?: string];

/** One short measurement. The simulation owns time and reservations. Receipt marks are a read-only sample. */
export class Trial {
	readonly lanes = new Reservations<number>();
	private readonly memory = new CacheService();
	readonly marks: Mark[] = [];
	readonly metrics = new Map<string, number>();
	readonly engine: Engine<{ perform: () => void }>;
	private horizon = 0;
	private readonly samples = new Map<string, Mark>();

	constructor(seed: number) {
		this.engine = new Engine<{ perform: () => void }>(
			{
				open() {},
				close() {},
				handle(_, e) {
					e.perform();
				},
			},
			seed,
		);
	}

	get now() {
		return this.engine.now;
	}
	at(at: number, perform: () => void, phase: 'delivery' | 'sample' = 'delivery') {
		this.horizon = Math.max(this.horizon, at);
		this.engine.schedule(at, { perform }, phase);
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
		this.horizon = Math.max(this.horizon, at, until ?? 0);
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
		// Events can enqueue more events. Always include the final instant.
		do {
			this.engine.advanceTo(Math.max(minimum, this.horizon + 1));
		} while (this.now <= this.horizon);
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
