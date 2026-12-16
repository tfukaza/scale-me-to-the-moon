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
export class FeedProjection {
	// Independently issued receipts for workloads that specify a customer order.
	// At most a page per source, never populated from a player's store.
	private readonly issued = new Map<number, number[]>();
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
		if (this.order) {
			const history = this.issued.get(author) ?? [];
			const limit = this.order === 'slot' ? 1 : this.pageSize;
			this.issued.set(author, combine([...history, post], 'revision', this.slots, limit));
		}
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
		if (this.members ? !this.members[author].includes(reader) : reader >= followers) return;
		const pull = this.plan
			? this.plan.fetch.includes(author)
			: followers > (this.reads?.above ?? this.prepareThrough);
		return pull ? 'direct' : 'list';
	}
	/** Route the request before any data is fetched. A selected list still
	 * needs a read when empty. An unmatched direct selector does no work. */
	selected(reader: number, captureOrder = false) {
		// Publication replaces a history array. Holding the issued references
		// pins the order even if the CPU queue crosses the next publication.
		const issued = captureOrder && this.order ? new Map<number, number[]>() : undefined;
		let list = this.reads?.list ?? false, direct = false;
		for (let author = 0; author < this.audiences.length; author++) {
			const source = this.sourceFor(reader, author);
			if (!source) continue;
			issued?.set(author, this.issued.get(author) ?? []);
			if (source === 'direct') direct = true;
			if (!this.reads && source === 'list') list = true;
		}
		return { list, direct, issued };
	}
	read(
		reader: number,
		lookup?: (author: number, ids: number[]) => readonly number[],
		duplicates?: (count: number) => void,
		trace?: SourceRead[],
		source?: FeedSource,
		tray?: readonly number[],
		issued: ReadonlyMap<number, number[]> = this.issued,
	) {
		const ordering = this.order ?? this.plan?.key ?? 'revision';
		const expected: number[] = [],
			result: number[] = tray ? [...tray] : [];
		let lookups = 0,
			usesList = source === 'direct' ? false : this.reads?.list ?? false;
		for (let author = 0; author < this.audiences.length; author++) {
			const route = this.sourceFor(reader, author);
			if (!route) continue;
			const ids = this.order ? (issued.get(author) ?? []) : this.source.clone(author, this.pageSize);
			expected.push(...ids);
			if (route === 'direct' && source !== 'list') {
				lookups++;
				const available = this.order ? this.source.clone(author, this.pageSize) : ids;
				const pulled = lookup ? lookup(author, available) : available;
				result.push(...pulled);
				trace?.push({ author, ids, pulled });
			} else {
				trace?.push({ author, ids });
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
			expected: page(expected),
			result: received,
			...(this.plan?.index && { box: saved, scanned: usesList ? saved?.examined : 0 }),
		};
	}
}
