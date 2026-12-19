import { RowStore } from './rows';

/** A revision number identifies a single input record across the whole finite workload. */
export type Keying = 'revision' | 'slot';
export type PackageIndex = 'scan' | 'owner';
export interface PackagePlan {
	/** Optional access path on the saved boxes. It never determines which records survive. */
	readonly index?: PackageIndex;
	readonly key: Keying;
	/** Selected source slots. A service can alternatively select by destination count. */
	readonly distribute: readonly number[];
	readonly fetch: readonly number[];
}
type Entry = { key: string; owner: number; slot: number; revision: number };
const descending = [{ field: 'revision', descending: true }] as const;

/** A bucket can keep every publication or just the current record in each named slot. */
export class PackageStore {
	private readonly rows: RowStore<Entry>;
	constructor(
		readonly by: Keying,
		readonly index: PackageIndex = 'owner',
	) {
		this.rows = RowStore.keyed<Entry>(
			'key',
			index === 'owner' ? { group: 'owner', order: descending, buckets: 1 } : undefined,
		);
	}
	put(owner: number, slot: number, revision: number) {
		const key = owner + '/' + (this.by === 'slot' ? slot : revision);
		const prior = this.rows.primary.get(key);
		if (prior && prior.revision >= revision) return false;
		this.rows.seed({ key, owner, slot, revision });
		return true;
	}
	select(owner: number, limit: number) {
		const { found, rows } = this.rows.read({ field: 'owner', value: owner, order: descending, limit });
		return { ids: found.map((row) => row.revision), examined: rows };
	}
	clone(owner: number, limit: number) {
		return this.select(owner, limit).ids;
	}
}
/** A merge consumes each identity just once. Pick the newest revision before applying a limit. */
export function newestDistinct(ids: readonly number[], limit: number) {
	return [...new Set(ids)].sort((a, b) => b - a).slice(0, limit);
}

export function combine(ids: readonly number[], key: Keying, slots: ReadonlyMap<number, number>, limit: number) {
	if (key === 'revision') return newestDistinct(ids, limit);
	const latest = new Map<number, number>();
	for (const id of ids) {
		const slot = slots.get(id);
		if (slot === undefined) continue;
		const old = latest.get(slot);
		if (old === undefined || old < id) latest.set(slot, id);
	}
	return [...latest.entries()]
		.sort(([a], [b]) => a - b)
		.slice(0, limit)
		.map(([, id]) => id);
}

/** An equijoin can have several matches for one key. The order of the inputs is immaterial to membership. */
export function pairBy<L, R, K>(
	left: readonly L[],
	right: readonly R[],
	leftKey: (row: L) => K,
	rightKey: (row: R) => K,
) {
	const bins = new Map<K, R[]>();
	for (const row of right) {
		const key = rightKey(row);
		const bin = bins.get(key);
		if (bin) bin.push(row);
		else bins.set(key, [row]);
	}
	const pairs: { left: L; right: R }[] = [];
	for (const a of left) {
		const bin = bins.get(leftKey(a));
		if (bin) for (const b of bin) pairs.push({ left: a, right: b });
	}
	return pairs;
}

/** Fixed numeric or text columns form a typed equality key. An empty key is
 * the same constant for every input. Include the column kind in unrelated domains. */
export function keyOf<T>(columns: readonly (keyof T)[]) {
	return (row: T) => JSON.stringify(columns.map((field) => row[field]));
}
