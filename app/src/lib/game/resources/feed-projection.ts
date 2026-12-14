import { RowStore } from './rows';

type Entry = { id: string; owner: number; post: number };
function lists() {
	return new RowStore<Entry>({ id: 'id', group: 'owner', order: [{ field: 'post', descending: true }], buckets: 1 });
}
function newest(store: RowStore<Entry>, owner: number) {
	return store.read({ field: 'owner', value: owner, order: [{ field: 'post', descending: true }], limit: 10 }).found;
}
function save(store: RowStore<Entry>, owner: number, post: number) {
	store.seed({ id: owner + '/' + post, owner, post });
}

/** Posts are numbered in publication order. Each writer's followers occupy reader IDs 0..count-1. */
export class FeedProjection {
	private readonly source = lists();
	private readonly prepared = lists();
	constructor(
		readonly audiences: readonly number[],
		readonly prepareThrough: number,
	) {}
	publish(author: number, post: number) {
		save(this.source, author, post);
		const followers = this.audiences[author];
		return followers <= this.prepareThrough ? followers : 0;
	}
	deliver(reader: number, post: number) {
		save(this.prepared, reader, post);
	}
	read(reader: number) {
		const expected: number[] = [],
			result: number[] = [];
		let lookups = 0,
			usesList = false;
		for (let author = 0; author < this.audiences.length; author++) {
			const followers = this.audiences[author];
			if (reader >= followers) continue;
			const pull = followers > this.prepareThrough;
			if (pull) lookups++;
			else usesList = true;
			for (const row of newest(this.source, author)) {
				expected.push(row.post);
				if (pull) result.push(row.post);
			}
		}
		if (usesList) {
			lookups++;
			for (const row of newest(this.prepared, reader)) result.push(row.post);
		}
		const page = (items: number[]) => items.sort((a, b) => b - a).slice(0, 10);
		return { lookups, expected: page(expected), result: page(result) };
	}
}
