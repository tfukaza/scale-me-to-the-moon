import { messageHopMs, type Packet, type Traffic } from '../../game/traffic';

// All partition work, including index maintenance, runs on this bounded wave's clock.
export const partitions = [0, 1, 2, 3] as const;
export type Value = string | number | boolean;
export type Row = Record<string, Value>;
export type Field<R> = Extract<keyof R, string>;
export interface Order<R> { field: Field<R>; descending?: boolean }
export interface IndexDef<R> {
	id: Field<R>;
	group: Field<R>;
	order: readonly Order<R>[];
	buckets: 1 | 4;
}
export interface Query<R> {
	field: Field<R>; value: Value; order: readonly Order<R>[]; limit: number;
	after?: readonly Value[]; watermark?: { field: Field<R>; max: number };
}
export interface ReadPlan<R> { nodes: number[]; work: number[]; rows: number; found: R[] }

export function hash(value: Value) {
	const str = String(value);
	let key = 2166136261;
	for (let i = 0; i < str.length; i++) key = Math.imul(key ^ str.charCodeAt(i), 16777619);
	return key >>> 0;
}

function compare(a: Value, b: Value) {
	if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b);
	return a < b ? -1 : a > b ? 1 : 0;
}
function compareRows<R extends Row>(a: R, b: R, order: readonly Order<R>[]) {
	for (const { field, descending } of order) {
		const diff = compare(a[field], b[field]);
		if (diff) return descending ? -diff : diff;
	}
	return 0;
}

export class FieldIndex<R extends Row> {
	private readonly records = new Map<Value, R>();
	private readonly groups = new Map<Value, Map<number, R[]>>();
	private readonly counts = partitions.map(() => 0);
	constructor(readonly def: IndexDef<R>) {}
	get(id: Value) { return this.records.get(id); }
	values() { return this.records.values(); }
	bucket(row: R) { return hash(row[this.def.id]) % this.def.buckets; }
	partition(row: R) { return (hash(row[this.def.group]) + this.bucket(row)) % partitions.length; }
	add(row: R) {
		const { id, group, order } = this.def;
		const old = this.records.get(row[id]);
		if (old) {
			this.counts[this.partition(old)]--;
			if (group !== id) {
				const list = this.groups.get(old[group])!.get(this.bucket(old))!;
				list.splice(list.indexOf(old), 1);
			}
		}
		this.records.set(row[id], row);
		this.counts[this.partition(row)]++;
		if (group === id) return;
		let buckets = this.groups.get(row[group]);
		if (!buckets) this.groups.set(row[group], buckets = new Map());
		const bucket = this.bucket(row);
		let rows = buckets.get(bucket);
		if (!rows) buckets.set(bucket, rows = []);
		let low = 0, high = rows.length;
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (compareRows(row, rows[mid], order) < 0) high = mid;
			else low = mid + 1;
		}
		rows.splice(low, 0, row);
	}
	read(q: Query<R>): ReadPlan<R> {
		const plan: ReadPlan<R> = { rows: 0, nodes: [], work: [], found: [] };
		const { group, id } = this.def;
		if (q.field === id && group === id && !q.after && !q.watermark) {
			const row = this.get(q.value);
			return { rows: 1, nodes: [hash(q.value) % 4], work: [2], found: row ? [row] : [] };
		}
		const afterCursor = (row: R) => {
			if (!q.after) return true;
			for (let i = 0; i < q.after.length; i++) {
				const { field, descending } = q.order[i];
				const diff = compare(row[field], q.after[i]);
				if (diff) return descending ? diff < 0 : diff > 0;
			}
			return false;
		};
		const withinWatermark = (row: R) => {
			if (!q.watermark) return true;
			const value = row[q.watermark.field];
			return typeof value === 'number' && value <= q.watermark.max;
		};
		if (group === q.field && group !== id) {
			const ordered = q.order.every((v, i) => v.field === this.def.order[i]?.field &&
				!!v.descending === !!this.def.order[i].descending);
			for (let bucket = 0; bucket < this.def.buckets; bucket++) {
				const rows = this.groups.get(q.value)?.get(bucket) ?? [];
				let low = 0, high = rows.length;
				while (ordered && q.after && low < high) {
					const mid = (low + high) >>> 1;
					if (afterCursor(rows[mid])) high = mid; else low = mid + 1;
				}
				let examined = 0, matched = 0;
				for (let i = low; i < rows.length; i++) {
					examined++;
					if (!withinWatermark(rows[i]) || (!ordered && !afterCursor(rows[i]))) continue;
					plan.found.push(rows[i]);
					if (ordered && ++matched === q.limit) break;
				}
				plan.nodes.push((hash(q.value) + bucket) % 4);
				plan.rows += examined;
				plan.work.push(2 + examined);
			}
		} else {
			for (const p of partitions) {
				plan.nodes.push(p);
				plan.rows += this.counts[p];
				plan.work.push(2 + this.counts[p]);
			}
			for (const row of this.records.values())
				if (row[q.field] === q.value && afterCursor(row) && withinWatermark(row)) plan.found.push(row);
		}
		plan.found.sort((a, b) => compareRows(a, b, q.order));
		if (plan.found.length > q.limit) plan.found.length = q.limit;
		return plan;
	}
}

interface Job { remaining: number; finish: () => void }
class WorkQueue {
	private jobs: Job[] = [];
	private head = 0;
	get length() { return this.jobs.length - this.head; }
	add(remaining: number, finish: () => void) { this.jobs.push({ remaining, finish }); }
	serve(budget: number) {
		while (this.length && budget > 0) {
			const job = this.jobs[this.head];
			const work = Math.min(job.remaining, budget);
			job.remaining -= work;
			budget -= work;
			if (!job.remaining) { this.head++; job.finish(); }
		}
		if (this.head && this.head * 2 >= this.jobs.length) {
			this.jobs.splice(0, this.head);
			this.head = 0;
		}
		return budget;
	}
}

export class DatabaseDisk {
	private readonly lanes = partitions.map(() => ({ quick: new WorkQueue(), regular: new WorkQueue() }));
	/** `traffic` records each piece of work as it crosses from the store to partition `pN` and waits there. */
	constructor(private readonly traffic?: Traffic, private readonly now: () => number = () => 0) {}
	queue(p: number) { return this.lanes[p].regular.length + this.lanes[p].quick.length; }
	enqueue(p: number, work: number, quick: boolean, finish: () => void, packet?: Packet) {
		const lane = this.lanes[p];
		const traffic = this.traffic;
		if (!traffic || !packet) {
			(quick ? lane.quick : lane.regular).add(work, finish);
			return;
		}
		const node = 'p' + p, at = this.now();
		traffic.count('store>' + node);
		traffic.leg(packet, 'store', node, at, at + messageHopMs);
		const stay = traffic.stay(packet, node, at + messageHopMs, Infinity, Infinity);
		(quick ? lane.quick : lane.regular).add(work, () => {
			const done = this.now();
			traffic.settle(stay, stay.arrive, done);
			traffic.countReply('store>' + node);
			traffic.leg(packet, 'store', node, done, done + messageHopMs, true);
			finish();
		});
	}
	step(budget: number) {
		for (const lane of this.lanes) lane.regular.serve(lane.quick.serve(budget));
	}
}

// Calling commit once publishes all of the fields of a row together.
export class FieldStore<R extends Row> {
	readonly primary: FieldIndex<R>;
	readonly secondary?: FieldIndex<R>;
	constructor(primary: IndexDef<R>, secondary?: IndexDef<R>) {
		this.primary = new FieldIndex(primary);
		if (secondary) this.secondary = new FieldIndex(secondary);
	}
	seed(row: R) { this.primary.add(row); this.secondary?.add(row); }
	read(query: Query<R>) {
		const index = this.secondary?.def.group === query.field ? this.secondary : this.primary;
		return index.read(query);
	}
	write(row: R, asyncIndex: boolean, enqueue: (p: number, units: number, finish: () => void) => void,
		ack: (nodes: number[]) => void, pending: (delta: number) => void) {
		const nodes = [this.primary.partition(row)];
		const commit = () => { this.primary.add(row); ack(nodes); };
		enqueue(nodes[0], 7, () => {
			const lookup = this.secondary;
			if (!lookup) { commit(); return; }
			const target = lookup.partition(row);
			if (!nodes.includes(target)) nodes.push(target);
			if (asyncIndex) { commit(); pending(1); }
			enqueue(target, 9, () => {
				lookup.add(row);
				if (asyncIndex) pending(-1); else commit();
			});
		});
	}
}
