/** The partitions a store spreads its rows over. Reads and writes cost work units on the partitions they touch. */
export const partitions = [0, 1, 2, 3] as const;
/** One disk work unit takes one simulated millisecond at the standard rate. */
export const rowReadBaseMs = 2;
export const rowScanMs = 1;
export const rowWriteMs = 7;
export const indexWriteMs = 9;
export type Value = string | number | boolean;
export type Row = Record<string, Value>;
export type Field<R> = Extract<keyof R, string>;
export interface Order<R> { field: Field<R>; descending?: boolean }
export interface IndexDef<R> {
	readonly partitionCount?: number;
	id: Field<R>;
	group: Field<R>;
	order: readonly Order<R>[];
	buckets: 1 | 4;
}
export interface Equality<R> { field: Field<R>; value: Value }
export interface Query<R> extends Equality<R> {
	readonly and?: Equality<R>;
	order: readonly Order<R>[]; limit: number;
	after?: readonly Value[]; watermark?: { field: Field<R>; max: number };
}
/** With no equality predicate the store must examine every row. */
type Scan<R> = Omit<Query<R>, 'field' | 'value' | 'and'> & { field?: never; value?: never; and?: never };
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

/**
 * One way a store keeps its rows findable: by id, and grouped and ordered for range reads. A read returns the
 * rows found and a plan of the partitions it touched and the work each cost, so a layout's speed follows from
 * how many rows it had to examine.
 */
export class RowIndex<R extends Row> {
	private readonly records = new Map<Value, R>();
	private readonly groups = new Map<Value, Map<number, R[]>>();
	readonly nodes: readonly number[];
	private readonly counts: number[];
	constructor(readonly def: IndexDef<R>) {
		this.nodes = def.partitionCount ? Array.from({length:def.partitionCount}, (_,i)=>i) : partitions;
		this.counts = this.nodes.map(() => 0);
	}
	sizeAt(node: number) { return this.counts[node]; }
	get(id: Value) { return this.records.get(id); }
	getMany(ids: ReadonlySet<Value>) {
		const found: R[] = [];
		for (const id of ids) {
			const row = this.get(id);
			if (row) found.push(row);
		}
		return found.sort((a, b) => compare(a[this.def.id], b[this.def.id]));
	}
	values() { return this.records.values(); }
	bucket(row: R) { return hash(row[this.def.id]) % this.def.buckets; }
	partition(row: R) { return (hash(row[this.def.group]) + this.bucket(row)) % this.nodes.length; }
	add(row: R) {
		const { id, group, order } = this.def;
		const old = this.records.get(row[id]);
		if (old) {
			this.counts[this.partition(old)]--;
			if (group !== id) {
				const previous = this.groups.get(old[group])!;
				const bucket = this.bucket(old);
				const list = previous.get(bucket)!;
				list.splice(list.indexOf(old), 1);
				if (!list.length && old[group] !== row[group]) {
					previous.delete(bucket);
					if (!previous.size) this.groups.delete(old[group]);
				}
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
	read(q: Query<R> | Scan<R>): ReadPlan<R> {
		const plan: ReadPlan<R> = { rows: 0, nodes: [], work: [], found: [] };
		const { group, id } = this.def;
		const seek = q.field === group ? q.value : q.and?.field === group ? q.and.value : undefined;
		const matches = (row: R) => (q.field === undefined || row[q.field] === q.value) &&
			(!q.and || row[q.and.field] === q.and.value);
		if (seek !== undefined && group === id && !q.after && !q.watermark) {
			const row = this.get(seek);
			return { rows: 1, nodes: [hash(seek) % this.nodes.length], work: [rowReadBaseMs], found: row && matches(row) ? [row] : [] };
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
		if (seek !== undefined && group !== id) {
			const ordered = q.order.every((v, i) => v.field === this.def.order[i]?.field &&
				!!v.descending === !!this.def.order[i].descending);
			for (let bucket = 0; bucket < this.def.buckets; bucket++) {
				const rows = this.groups.get(seek)?.get(bucket) ?? [];
				let low = 0, high = rows.length;
				while (ordered && q.after && low < high) {
					const mid = (low + high) >>> 1;
					if (afterCursor(rows[mid])) high = mid; else low = mid + 1;
				}
				let examined = 0, matched = 0;
				for (let i = low; i < rows.length; i++) {
					examined++;
					if (!matches(rows[i]) || !withinWatermark(rows[i]) || (!ordered && !afterCursor(rows[i]))) continue;
					plan.found.push(rows[i]);
					if (ordered && ++matched === q.limit) break;
				}
				plan.nodes.push((hash(seek) + bucket) % this.nodes.length);
				plan.rows += examined;
				plan.work.push(rowReadBaseMs + rowScanMs * examined);
			}
		} else {
			for (const p of this.nodes) {
				plan.nodes.push(p);
				plan.rows += this.counts[p];
				plan.work.push(rowReadBaseMs + rowScanMs * this.counts[p]);
			}
			for (const row of this.records.values())
				if (matches(row) && afterCursor(row) && withinWatermark(row)) plan.found.push(row);
		}
		plan.found.sort((a, b) => compareRows(a, b, q.order));
		if (plan.found.length > q.limit) plan.found.length = q.limit;
		return plan;
	}
}

/**
 * Rows behind a primary index and an optional second lookup. Every table of rows in the game is one of these.
 * A write publishes all the fields of a row together; a second lookup is maintained in the same write, or
 * afterwards when the store acknowledges first and indexes later.
 */
export class RowStore<R extends Row> {
	/** A stamp can open a second, ordered path to the same records. Both
	 * paths always use the same row identity, including on a re-stamp. */
	static keyed<R extends Row>(id: Field<R>, lookup?: Omit<IndexDef<R>, 'id'>, partitionCount?: number) {
		return new RowStore<R>(
			{ id, group: id, order: [], buckets: 1, partitionCount },
			lookup && { ...lookup, id, partitionCount: lookup.partitionCount ?? partitionCount },
		);
	}
	readonly primary: RowIndex<R>;
	readonly secondary?: RowIndex<R>;
	constructor(primary: IndexDef<R>, secondary?: IndexDef<R>) {
		this.primary = new RowIndex(primary);
		if (secondary) this.secondary = new RowIndex(secondary);
	}
	/** One visibility boundary for an insert or a full replacement. Timed
	 * callers invoke this only once all synchronous work has completed. */
	replace(row: R) { this.primary.add(row); this.secondary?.add(row); }
	seed(row: R) { this.replace(row); }
	/** A single commit after the caller's service interval. A key collision
	 * returns the original row and leaves both indexes untouched. */
	insertIfAbsent(row: R): R | undefined {
		const conflict = this.primary.get(row[this.primary.def.id]);
		if (!conflict) this.replace(row);
		return conflict;
	}
	read(query: Query<R> | Scan<R>) {
		const index = this.secondary && (this.secondary.def.group === query.field || this.secondary.def.group === query.and?.field)
			? this.secondary : this.primary;
		return index.read(query);
	}
	write(row: R, asyncIndex: boolean, enqueue: (p: number, units: number, finish: () => void) => void,
		ack: (nodes: number[]) => void, pending: (delta: number) => void,
		condition?: { operation: 'Create' | 'Update'; reject: () => void }) {
		const nodes = [this.primary.partition(row)];
		// A conflict is decided when the write would become visible. Two
		// concurrent creates must not both succeed, even with different stamps.
		const commit = (indexLater = false) => {
			const conflict = condition && this.primary.get(row[this.primary.def.id]);
			if (condition && (condition.operation === 'Create' ? !!conflict : !conflict)) {
				condition.reject();
				return false;
			}
			if (indexLater) this.primary.add(row);
			else this.replace(row);
			ack(nodes);
			return true;
		};
		enqueue(nodes[0], rowWriteMs, () => {
			const lookup = this.secondary;
			if (!lookup) { commit(); return; }
			const target = lookup.partition(row);
			if (!nodes.includes(target)) nodes.push(target);
			if (asyncIndex) { if (!commit(true)) return; pending(1); }
			enqueue(target, indexWriteMs, () => {
				if (asyncIndex) { lookup.add(row); pending(-1); }
				else commit();
			});
		});
	}
}
