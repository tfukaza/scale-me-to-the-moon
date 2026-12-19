import { PackageStore, combine, type Keying, type PackagePlan } from './package-store';

export type FeedSource = 'list' | 'direct';
/** Posts are numbered in publication order. Without explicit membership, reader IDs run from zero to count minus one. */
export interface FeedReads {
	list: boolean;
	above: number;
	/** A wired first reader fills the tray before any remaining source is requested. */
	first?: FeedSource;
	/** Separate readers can start a saved read alongside direct cache probes. */
	independent?: boolean;
}
export interface SourceRead {
	readonly author: number;
	readonly ids: readonly number[];
	readonly pulled?: readonly number[];
	readonly returned?: number;
	readonly stored?: number;
}
export interface BoxRead {
	readonly ids: readonly number[];
	readonly examined: number;
}
function follows(reader: number, count: number, members?: readonly number[]) {
	return members ? members.includes(reader) : reader < count;
}

/** What publishers promised, independent of the chosen keys, fan-out, queries or cache.
 * Immutable replacements let concurrent visits hold different editions of a page. */
export class PublicationHistory {
	private readonly issued = new Map<number, readonly number[]>();

	constructor(
		private readonly audiences: readonly number[],
		private readonly pageSize: number,
		private readonly members?: readonly (readonly number[])[],
		private readonly order: Keying = 'revision',
	) {}

	publish(author: number, post: number) {
		// Publication numbers increase in commit order. Only the newest page per author can qualify.
		const previous = this.issued.get(author) ?? [];
		this.issued.set(author, this.order === 'slot' ? [post] : [post, ...previous].slice(0, this.pageSize));
	}

	snapshot(reader: number) {
		const sources = new Map<number, readonly number[]>();
		const ids: number[] = [];
		for (let author = 0; author < this.audiences.length; author++) {
			if (!follows(reader, this.audiences[author], this.members?.[author])) continue;
			const posts = this.issued.get(author) ?? [];
			sources.set(author, posts);
			ids.push(...posts);
		}
		if (this.order === 'revision') ids.sort((a, b) => b - a);
		return { sources, expected: ids.slice(0, this.pageSize) };
	}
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
		/** The order defines how to merge results, independently of the storage key. */
		readonly order?: Keying,
	) {
		this.source = new PackageStore(plan?.key ?? 'revision');
		this.prepared = new PackageStore(plan?.key ?? 'revision', plan?.index);
		if (
			members &&
			(members.length !== audiences.length ||
				members.some((ids, i) => ids.length !== audiences[i] || new Set(ids).size !== ids.length))
		)
			throw new RangeError('Invalid membership');
	}
	publish(author: number, post: number) {
		this.source.put(author, author, post);
		if (this.plan?.key === 'slot' || this.order === 'slot') this.slots.set(post, author);
		const followers = this.audiences[author];
		const selected = this.plan ? this.plan.distribute.includes(author) : followers <= this.prepareThrough;
		return selected ? followers : 0;
	}
	deliver(reader: number, post: number) {
		this.prepared.put(reader, this.slots.get(post) ?? post, post);
	}
	private sourceFor(reader: number, author: number): FeedSource | undefined {
		const followers = this.audiences[author];
		if (!follows(reader, followers, this.members?.[author])) return;
		const pull = this.plan
			? this.plan.fetch.includes(author)
			: followers > (this.reads?.above ?? this.prepareThrough);
		return pull ? 'direct' : 'list';
	}
	/** Route the request before any data is fetched. A selected list still
	 * needs a read when empty. An unmatched direct selector does no work. */
	selected(reader: number) {
		let list = this.reads?.list ?? false, direct = false;
		for (let author = 0; author < this.audiences.length; author++) {
			const source = this.sourceFor(reader, author);
			if (!source) continue;
			if (source === 'direct') direct = true;
			if (!this.reads && source === 'list') list = true;
		}
		return { list, direct };
	}
	read(
		reader: number,
		lookup?: (author: number, ids: number[]) => readonly number[],
		duplicates?: (count: number) => void,
		trace?: SourceRead[],
		source?: FeedSource,
		tray?: readonly number[],
	) {
		const ordering = this.order ?? 'revision';
		const result: number[] = tray ? [...tray] : [];
		let lookups = 0,
			usesList = source === 'direct' ? false : this.reads?.list ?? false;
		for (let author = 0; author < this.audiences.length; author++) {
			const route = this.sourceFor(reader, author);
			if (!route) continue;
			if (route === 'direct' && source !== 'list') {
				lookups++;
				const available = this.source.clone(author, this.pageSize);
				const pulled = lookup ? lookup(author, available) : available;
				result.push(...pulled);
				trace?.push({ author, ids: [], pulled });
			} else {
				trace?.push({ author, ids: [] });
				if (!this.reads && source !== 'direct') usesList = true;
			}
		}
		// An inspection observes the same point-in-time snapshot even if the plan skips
		// the box. Only the selected lookup consumes service capacity.
		const saved =
			usesList || (trace && (this.plan?.index || ordering === 'slot'))
				? this.prepared.select(reader, this.pageSize)
				: undefined;
		const box = saved?.ids ?? [];
		if (usesList) {
			lookups++;
			result.push(...box);
		}
		const page = (items: number[]) => combine(items, ordering, this.slots, this.pageSize);
		duplicates?.(result.length - new Set(result).size);
		const received = page(result);
		if (trace && ordering === 'slot') {
			const bySlot = new Map(received.map((id) => [this.slots.get(id), id]));
			const stored = new Map(box.map((id) => [this.slots.get(id), id]));
			for (const [i, source] of trace.entries())
				trace[i] = { ...source, returned: bySlot.get(source.author), stored: stored.get(source.author) };
		}
		return {
			lookups,
			result: received,
			...(this.plan?.index && { box: saved, scanned: usesList ? saved?.examined : 0 }),
		};
	}
}
