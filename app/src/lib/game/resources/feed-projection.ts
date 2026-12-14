import { RowStore } from './rows';

type Entry = { id: string; owner: number; post: number };
function lists() {
	return new RowStore<Entry>({ id: 'id', group: 'owner', order: [{ field: 'post', descending: true }], buckets: 1 });
}
function newest(store: RowStore<Entry>, owner: number, limit: number) {
	return store.read({ field: 'owner', value: owner, order: [{ field: 'post', descending: true }], limit }).found;
}
function save(store: RowStore<Entry>, owner: number, post: number) {
	store.seed({ id: owner + '/' + post, owner, post });
}

/** Posts are numbered in publication order. Without explicit membership, reader IDs run from zero to count minus one. */
export interface FeedReads { list: boolean; above: number }
export interface SourceRead {
	readonly author: number;
	readonly ids: readonly number[];
	readonly pulled?: readonly number[];
}
export class FeedProjection {
	private readonly source = lists();
	private readonly prepared = lists();
	constructor(
		readonly audiences: readonly number[],
		readonly prepareThrough: number,
		readonly reads?: FeedReads,
		readonly pageSize = 10,
		readonly members?: readonly (readonly number[])[],
	) {
		if (members && (members.length !== audiences.length || members.some((ids, i) =>
			ids.length !== audiences[i] || new Set(ids).size !== ids.length))) throw new RangeError('Invalid membership');
	}
	publish(author: number, post: number) {
		save(this.source, author, post);
		const followers = this.audiences[author];
		return followers <= this.prepareThrough ? followers : 0;
	}
	deliver(reader: number, post: number) {
		save(this.prepared, reader, post);
	}
	read(reader: number, lookup?: (author: number, ids: number[]) => readonly number[], duplicates?: (count: number) => void, trace?: SourceRead[]) {
		const expected: number[] = [],
			result: number[] = [];
		let lookups = 0,
			usesList = this.reads?.list ?? false;
		for (let author = 0; author < this.audiences.length; author++) {
			const followers = this.audiences[author];
			if (this.members ? !this.members[author].includes(reader) : reader >= followers) continue;
			const pull = followers > (this.reads?.above ?? this.prepareThrough);
			const ids = newest(this.source, author, this.pageSize).map(row => row.post);
			expected.push(...ids);
			if (pull) {
				lookups++;
				const pulled = lookup ? lookup(author, ids) : ids;
				result.push(...pulled);
				trace?.push({author, ids, pulled});
			} else {
				trace?.push({author, ids});
				if (!this.reads) usesList = true;
			}
		}
		if (usesList) {
			lookups++;
			for (const row of newest(this.prepared, reader, this.pageSize)) result.push(row.post);
		}
		const page = (items: number[]) => items.sort((a, b) => b - a).slice(0, this.pageSize);
		const unique = new Set(result);
		duplicates?.(result.length - unique.size);
		return { lookups, expected: page(expected), result: page([...unique]) };
	}
}
