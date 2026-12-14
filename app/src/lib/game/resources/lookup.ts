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
export interface Film {
	language: string;
	genre: string;
}
export function lookup(rows: readonly Film[], query: Film, plan: string) {
	const pair = (r: Film) => JSON.stringify([r.language, r.genre]);
	const language = new PostingIndex(rows, (r) => r.language).get(query.language);
	const genre = new PostingIndex(rows, (r) => r.genre).get(query.genre);
	const joint = plan.includes('Composite');
	const intersect = plan === 'PostgreSQL';
	const ids = joint ? new PostingIndex(rows, pair).get(pair(query)) : language;
	const candidates = Array.from(ids).filter((id) => !intersect || genre.has(id));
	const found = candidates.filter((id) => pair(rows[id]) === pair(query));
	const entries = ids.size + (intersect ? genre.size : 0);
	return {
		found,
		entries,
		fetched: candidates.length,
		indexes: joint ? 3 : 2,
		work: entries * 0.25 + candidates.length * 2,
	};
}
