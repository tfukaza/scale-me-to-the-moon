import { PackageStore, combine, type PackagePlan } from './package-store';

/** Posts are numbered in publication order. Without explicit membership, reader IDs run from zero to count minus one. */
export interface FeedReads {
	list: boolean;
	above: number;
}
export interface SourceRead {
	readonly author: number;
	readonly ids: readonly number[];
	readonly pulled?: readonly number[];
	readonly returned?: number;
	readonly stored?: number;
}
export class FeedProjection {
	private readonly source: PackageStore;
	private readonly prepared: PackageStore;
	private readonly slots = new Map<number, number>();
	constructor(
		readonly audiences: readonly number[],
		readonly prepareThrough: number,
		readonly reads?: FeedReads,
		readonly pageSize = 10,
		readonly members?: readonly (readonly number[])[],
		readonly plan?: PackagePlan,
	) {
		this.source = new PackageStore(plan?.key ?? 'revision');
		this.prepared = new PackageStore(plan?.key ?? 'revision');
		if (
			members &&
			(members.length !== audiences.length ||
				members.some((ids, i) => ids.length !== audiences[i] || new Set(ids).size !== ids.length))
		)
			throw new RangeError('Invalid membership');
	}
	publish(author: number, post: number) {
		this.source.put(author, author, post);
		if (this.plan?.key === 'slot') this.slots.set(post, author);
		const followers = this.audiences[author];
		const selected = this.plan ? this.plan.distribute.includes(author) : followers <= this.prepareThrough;
		return selected ? followers : 0;
	}
	deliver(reader: number, post: number) {
		this.prepared.put(reader, this.slots.get(post) ?? post, post);
	}
	read(
		reader: number,
		lookup?: (author: number, ids: number[]) => readonly number[],
		duplicates?: (count: number) => void,
		trace?: SourceRead[],
	) {
		const expected: number[] = [],
			result: number[] = [];
		let lookups = 0,
			usesList = this.reads?.list ?? false;
		for (let author = 0; author < this.audiences.length; author++) {
			const followers = this.audiences[author];
			if (this.members ? !this.members[author].includes(reader) : reader >= followers) continue;
			const pull = this.plan
				? this.plan.fetch.includes(author)
				: followers > (this.reads?.above ?? this.prepareThrough);
			const ids = this.source.clone(author, this.pageSize);
			expected.push(...ids);
			if (pull) {
				lookups++;
				const pulled = lookup ? lookup(author, ids) : ids;
				result.push(...pulled);
				trace?.push({ author, ids, pulled });
			} else {
				trace?.push({ author, ids });
				if (!this.reads) usesList = true;
			}
		}
		// An inspection observes the same point-in-time snapshot even if the plan skips
		// the box. Only the selected lookup consumes service capacity.
		const box = usesList || (trace && this.plan?.key === 'slot') ? this.prepared.clone(reader, this.pageSize) : [];
		if (usesList) {
			lookups++;
			result.push(...box);
		}
		const page = (items: number[]) => combine(items, this.plan?.key ?? 'revision', this.slots, this.pageSize);
		duplicates?.(result.length - new Set(result).size);
		const received = page(result);
		if (trace && this.plan?.key === 'slot') {
			const bySlot = new Map(received.map((id) => [this.slots.get(id), id]));
			const stored = new Map(box.map((id) => [this.slots.get(id), id]));
			for (const [i, source] of trace.entries())
				trace[i] = { ...source, returned: bySlot.get(source.author), stored: stored.get(source.author) };
		}
		return { lookups, expected: page(expected), result: received };
	}
}
