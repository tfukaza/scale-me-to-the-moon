/** Posting lists hold record IDs. Index work and fetching whole records have different costs. */
export class PostingIndex<T> {
	private lists = new Map<string, Set<number>>();
	constructor(
		readonly rows: readonly T[],
		readonly key: (row: T) => string,
	) {
		rows.forEach((row, i) => {
			const k = key(row);
			let list = this.lists.get(k);
			if (!list) this.lists.set(k, (list = new Set()));
			list.add(i);
		});
	}
	get(key: string): ReadonlySet<number> {
		return this.lists.get(key) ?? new Set();
	}
}
export type IndexPlan = 'scan' | 'filter' | 'intersect' | 'composite';

/** Compare two equality predicates using individual or combined posting lists. */
export function lookup<T>(rows: readonly T[], query: T, plan: IndexPlan,
	first: (row: T) => string, second: (row: T) => string) {
	const pair = (row: T) => JSON.stringify([first(row), second(row)]);
	const joint = plan === 'composite';
	const key = joint ? pair : first;
	const ids = plan === 'scan' ? undefined : new PostingIndex(rows, key).get(key(query));
	const other = plan === 'intersect' ? new PostingIndex(rows, second).get(second(query)) : undefined;
	const candidates = ids ? Array.from(ids).filter(id => !other || other.has(id)) : Array.from(rows.keys());
	const found = candidates.filter(id => pair(rows[id]) === pair(query));
	const entries = (ids?.size ?? 0) + (other?.size ?? 0);
	return {
		found,
		candidates,
		entries,
		fetched: candidates.length,
		indexes: joint ? 3 : 2,
		work: entries * 0.25 + candidates.length * 2,
	};
}
