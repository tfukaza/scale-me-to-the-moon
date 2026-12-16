import type { Keying, PackagePlan } from '../game/resources/package-store';
import { fill, lookup } from '../game/resources/cache';
import { Engine } from '../game/engine/engine';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { defaultCachePolicy } from './cache-policy';
import { FeedProjection, type BoxRead, type FeedReads, type FeedSource, type SourceRead } from '../game/resources/feed-projection';
import { WorkLanes } from '../game/resources/lanes';
import { ModuleHost } from '../game/resources/module-host';
import { fifo } from '../game/work-queue';
import { messageHopMs as hop, type Packet } from '../game/traffic';
import type { Board } from './topology';
import type { RunEvent } from '../measure/run';

interface Update extends Delivery {
	post: number;
	key: number;
	published: number;
	kind: 'job';
}
interface Read {
	packet: Packet;
	at: number;
	current: boolean;
	page?: FeedPage;
}
type Event = Read | { resume: () => void };
interface ReadTrace {
	sources: SourceRead[];
	hits: Set<number>;
	probe?: { depart: number; returned: number };
	parallel?: FeedPage['parallel'];
}
interface Query { readonly id: number; readonly source: FeedSource }
const cacheMs = 2;
const probeMs = hop * 2 + cacheMs;
const readerSources: readonly FeedSource[] = ['list', 'direct'];
export interface ReaderWork {
	/** The original visit, including when a branch has its own SQL packet. */
	readonly packet: Packet;
	readonly sent: number;
	readonly source: FeedSource;
	readonly phase: 'prep' | 'pack';
	readonly arrive: number;
	readonly start: number;
	readonly end: number;
}
export interface FeedLoad {
	program?: PackagePlan;
	/** Optional CPU milliseconds per participating reader. Excludes storage and transport. */
	readerCost?: { readonly prep: number; readonly pack: number };
	/** What a visitor asks for, separate from the player's primary key. */
	order?: Keying;
	audiences: number[];
	members?: readonly (readonly number[])[];
	writers: number[];
	burst: number;
	refreshAfter?: number;
}
export interface FeedPage {
	readonly packet: Packet;
	readonly sent: number;
	readonly at: number;
	readonly expected: readonly number[];
	readonly received: readonly number[];
	readonly sources: readonly SourceRead[];
	readonly hits: ReadonlySet<number>;
	readonly box?: BoxRead;
	readonly probe?: { readonly depart: number; readonly returned: number };
	readonly parallel?: { readonly queries: readonly Query[]; readonly last: number };
	readonly chain?: {
		readonly first: FeedSource;
		readonly at: number;
		readonly ids: readonly number[];
		readonly full: boolean;
		readonly queries: readonly Query[];
	};
}
export type PendingTransfer = Pick<FeedPage, 'packet' | 'sent' | 'sources' | 'hits'> & {
	readonly chain: NonNullable<FeedPage['chain']>;
};
type PendingParallel = Pick<FeedPage, 'packet' | 'sent'> & {
	readonly queries: readonly Query[];
};
interface Routes {
	input: string;
	app: string;
	db: string;
	queue?: string;
	worker?: string;
	cache?: { id: string; ttl: number; invalidate: boolean };
}
export interface FeedTiming { duration: number; first: number; spacing: number; visitsAfter: number; deadline: number; pageSize: number }

/** Bounded episode. A list insert costs 10 ms and maintaining the owner index
 * another 10 ms. One 10 ms query unit examines up to one page of rows. */
export class FeedService {
	private readonly broker = new BrokerQueue<Update>({ capacity: 2048, policy: fifo, ack: 'commit', deliveries: 1 });
	private readonly workers = new WorkerSlots<Update, BrokerQueue<Update>>();
	private readonly engine: Engine<Event>;
	private readonly data: FeedProjection;
	private readonly queries: WorkLanes;
	private readonly readers?: ModuleHost<FeedSource>;
	private readonly eventsDue: RunEvent[] = [];
	// Retained only for observed, unfinished visits. A downstream queue
	// can still own the tray when this finite workload closes.
	private readonly transfers = new Map<number, PendingTransfer>();
	private readonly splits = new Map<number, PendingParallel>();
	private readonly examples: string[][] = [];
	// At most one entry per writer in this replay. All readers share these IDs.
	private readonly copies = new Map<number, {ids: number[]; available: number; expires: number}>();
	private readonly invalidated = new Map<number, number>();
	private hits = 0;
	private misses = 0;
	private database = 0;
	private savedRows = 0;
	private missing = 0;
	private duplicates = 0;
	private sequence = 0;
	private writes = 0;
	private worstLag = 0;
	private offered = 0;
	private timely = 0;
	private outdated = 0;
	private lookups = 0;
	private longest = 0;
	private peak = 0;
	readonly planned: { at: number; label: string }[] = [];
	constructor(
		private readonly board: Board,
		private readonly route: Routes,
		private readonly load: FeedLoad & FeedTiming,
		threshold: number,
		private readonly reads: FeedReads | undefined,
		seed: number,
		private readonly onPage?: (page: FeedPage) => void,
		private readonly onWork?: (work: ReaderWork) => void,
	) {
		const { first, spacing, visitsAfter } = load;
		if (load.readerCost) {
			const { prep, pack } = load.readerCost;
			if (!Number.isFinite(prep) || prep < 0 || !Number.isFinite(pack) || pack < 0)
				throw new RangeError('Reader costs must be finite, non-negative milliseconds');
			if (prep || pack) this.readers = new ModuleHost(readerSources, []);
		}
		this.data = new FeedProjection(load.audiences, threshold, reads, load.pageSize, load.members, load.program, load.order);
		for (let author = 0; author < load.audiences.length; author++) {
			const followers = this.data.publish(author, author + 1);
			for (let reader = 0; reader < followers; reader++) this.data.deliver(load.members?.[author][reader] ?? reader, author + 1);
		}
		for (let i = 0; i < load.writers.length; i++) {
			const at = first + spacing * i;
			this.planned.push(
				{ at: at / 1000, label: 'Publish to ' + load.audiences[load.writers[i]] + ' followers' },
				{ at: (at + visitsAfter) / 1000, label: load.burst === 1 ? 'One visit' : load.burst + ' visits' },
			);
			if (load.refreshAfter) this.planned.push({at: (at + visitsAfter + load.refreshAfter) / 1000, label: 'Readers refresh'});
		}
		if (route.worker) this.workers.add(route.worker, [this.broker], 1);
		this.engine = new Engine<Event>(
			{
				open: (tick) => {
					this.step(tick * 10);
					return undefined;
				},
				close: (tick) => {
					if (tick % 100 === 99) this.engine.traffic.roll();
				},
				handle: (at, read) => {
					if ('resume' in read) return read.resume();
					this.engine.traffic.end(read.packet.id, at, false);
					const delay = at - read.at;
					this.longest = Math.max(this.longest, delay);
					if (!read.current) this.outdated++;
					else if (delay <= load.deadline) this.timely++;
					if (read.page?.chain) this.transfers.delete(read.packet.id);
					if (read.page?.parallel) this.splits.delete(read.packet.id);
					if (read.page) this.onPage?.(read.page);
				},
			},
			seed,
			{ intervalMs: 10, durationMs: load.duration },
		);
		this.queries = new WorkLanes([route.db]);
	}
	private publish(author: number, post: number, at: number) {
		const { app, db, input, queue } = this.route;
		const traffic = this.engine.traffic;
		traffic.trip({ id: ++this.sequence, kind: 'edit', key: post }, [input, app, db], at - 20, 6);
		const count = this.data.publish(author, post);
		const cache = this.route.cache;
		if (cache?.invalidate) {
			// Fence outstanding misses even when there isn't a resident copy yet.
			this.invalidated.set(author, at);
			if (this.copies.delete(author))
				traffic.trip({id: ++this.sequence, kind: 'edit', key: author}, [app, cache.id], at, 2);
		}
		this.eventsDue.push({
			at: at / 1000,
			kind: 'traffic',
			label: 'Post ' + post + ' saved · ' + count + ' list updates',
		});
		if (queue)
			for (let rank = 0; rank < count; rank++) {
				const job: Update = {
					id: ++this.sequence,
					key: this.load.members?.[author][count - rank - 1] ?? count - rank - 1,
					kind: 'job',
					state: 'waiting',
					attempts: 0,
					eligible: at + hop,
					published: at,
					post,
				};
				if (this.broker.admit(job)) {
					traffic.count(app + '>' + queue);
					traffic.leg(job, app, queue, at, at + hop);
				}
			}
		this.peak = Math.max(this.peak, this.broker.depth);
	}
	get insertMs() {
		return this.load.program?.index === 'scan' ? 10 : 20;
	}
	private visit(reader: number, at: number, example: boolean) {
		const { input, app, cache } = this.route;
		const traffic = this.engine.traffic;
		const packet: Packet = { id: ++this.sequence, kind: 'read', key: reader };
		const trace: ReadTrace | undefined = this.onPage ? { sources: [], hits: new Set() } : undefined;
		const first = this.reads?.first;
		const split = !first && cache && this.reads?.independent && this.reads.list;
		const selected = this.readers || split ? this.data.selected(reader, !!this.readers) : undefined;
		const parallel = split && selected?.direct;
		const queries: Query[] = [];
		this.offered++;
		traffic.count(input + '>' + app);
		traffic.leg(packet, input, app, at, at + hop);
		// The order belongs to the original arrival, even if a second source
		// sees a later cache expiry, publication or delivery into the saved box.
		let expected: number[] | undefined;
		let box: BoxRead | undefined;
		let chain: FeedPage['chain'];
		let partial: readonly number[] | undefined;
		let joined: ((time: number) => void) | undefined;
		let returned = 0, last = packet.id, latest = at;
		// Storage announces a future completion when its last service unit
		// starts. Reserve only when the result actually reaches the reader.
		// Earlier arrivals must still be able to acquire the CPU meanwhile.
		const reserve = (arrive: number, phase: ReaderWork['phase'], only: FeedSource | undefined,
			done: (at: number) => void) => {
			const duration = this.load.readerCost?.[phase];
			const host = this.readers;
			if (!duration || !host || !selected || (only && !selected[only])) return done(arrive);
			const acquire = () => {
				let ready = arrive;
				for (const source of readerSources) {
					if (!selected[source] || (only && source !== only)) continue;
					const slot = host.reserve(source, arrive, duration);
					if (typeof slot === 'string') throw Error('Missing reader CPU');
					ready = Math.max(ready, slot.finish);
					this.onWork?.({ packet, sent: at, source, phase, arrive, start: slot.start, end: slot.finish });
				}
				if (ready === arrive) done(ready);
				else this.engine.schedule(ready, { resume: () => done(ready) });
			};
			if (arrive > this.engine.now) this.engine.schedule(arrive, { resume: acquire });
			else acquire();
		};
		const run = (arrive: number, source?: FeedSource) =>
			reserve(arrive, 'prep', source, (start) => dispatch(start, source));
		const dispatch = (start: number, source?: FeedSource) => {
			// A cache delivery wins a tie with a probe. In particular a second
			// reader may reach Redis between two database service ticks.
			const probe = cache && source !== 'list' && (!this.readers || selected?.direct);
			const arrive = probe || parallel ? start + hop : start;
			if (arrive <= this.engine.now) resolve(start, source);
			else this.engine.schedule(arrive, { resume: () => resolve(start, source) }, probe || parallel ? 'sample' : 'delivery');
		};
		const resolve = (start: number, source?: FeedSource) => {
			const second = chain !== undefined || partial !== undefined;
			let task = chain ? { ...packet, id: ++this.sequence } : packet;
			const fills = new Map<number, number[]>();
			let hits = 0;
			const sources: SourceRead[] | undefined = second && trace ? [] : trace?.sources;
			const page = this.data.read(reader, cache ? (author, ids) => {
				if (trace) trace.probe ??= { depart: start, returned: start + probeMs };
				traffic.trip({id: ++this.sequence, kind: 'read', key: author}, [app, cache.id], start, cacheMs);
				const held = lookup(this.copies, author, start + hop);
				if (held) {
					trace?.hits.add(author);
					this.hits++;
					hits++;
					return held.ids;
				}
				this.misses++;
				fills.set(author, ids);
				return ids;
			} : undefined, count => this.duplicates += count, sources, source, chain?.ids ?? partial, selected?.issued);
			if (parallel && source === 'direct') task = { ...packet, id: ++this.sequence };
			const wanted = expected ??= page.expected;
			if (!second || source === 'list') box = page.box;
			if (second && trace && sources) {
				// Preserve the original IDs for missing-record evidence. Only
				// the stage that issued direct lookups can supply pulled rows.
				trace.sources = sources.map((row, i) => {
					const old = trace.sources[i];
					return source === 'direct'
						? { ...row, ids: old.ids, stored: old.stored }
						: { ...row, ids: old.ids, pulled: old.pulled };
				});
			}
			const { result, lookups, scanned } = page;
			const full = result.length >= this.load.pageSize;
			const follow = first && !second && !full;
			if (!follow && (!parallel || second)) this.missing += wanted.filter(id => !result.includes(id)).length;
			const reads = lookups - hits;
			const extraPages = scanned ? Math.max(0, Math.ceil(scanned / this.load.pageSize) - 1) : 0;
			const work = reads + extraPages;
			this.database += reads;
			this.savedRows += scanned ?? 0;
			this.lookups += lookups;
			if (source && work) queries.push({ id: task.id, source });
			const finish = (time: number) => {
				if (first && !second) {
					chain = { first, at: time, ids: result, full, queries };
					if (trace) this.transfers.set(packet.id, { packet, sent: at, chain, ...trace });
					if (follow) {
						// No network hop across a local lead. Start the next
						// operation when the upstream result reaches the app.
						run(time, first === 'direct' ? 'list' : 'direct');
						return;
					}
					if (first === 'direct' && box) box = { ids: box.ids, examined: 0 };
				}
				if (second && !parallel) traffic.end(task.id, time, false);
				const current = result.length === wanted.length && wanted.every((v, i) => result[i] === v);
				traffic.countReply(input + '>' + app);
				traffic.leg(packet, input, app, time, time + hop, true);
				const delivered = trace && { packet, sent: at, at: time + hop, expected: wanted,
					received: result, ...(box && {box}), ...(chain && {chain}), ...trace };
				this.engine.schedule(time + hop, { packet, at, current, page: delivered });
				if (example) this.examples.push([String(at), wanted.join(', '), result.join(', '), String(time + hop - at)]);
			};
			// An empty selector has no network leg. The peer receives the
			// untouched tray on arrival, even within the same service tick.
			if (follow && !lookups) return finish(start);
			if (parallel) {
				// Merge both snapshots regardless of how full either tray is.
				// The second snapshot owns the merged page, but either branch
				// can be last to finish packing.
				if (second) joined = finish;
				else {
					partial = result;
					if (trace) this.splits.set(packet.id, { packet, sent: at, queries });
				}
			}
			this.query(task, start, hits, fills, work, time => {
				if (parallel && fills.size) traffic.end(task.id, time, false);
				reserve(time, 'pack', source, end => {
					if (!parallel) return finish(end);
					if (end > latest) {
						last = task.id;
						latest = end;
					}
					if (++returned !== 2 || !joined) return;
					if (trace) trace.parallel = { queries, last };
					joined(latest);
				});
			});
		};
		// A Redis probe needn't wait for the list reader's CPU, or vice
		// versa. Without Redis the two readers prepare one SQL batch.
		if (parallel) {
			run(at + hop, 'list');
			run(at + hop, 'direct');
		} else run(at + hop, first);
	}

	/** One measured DB round trip, shared by batched, parallel and serial reads. */
	private query(packet: Packet, at: number, hits: number, fills: Map<number, number[]> | undefined, work: number,
		finish: (at: number) => void) {
		const { app, db, cache } = this.route;
		const traffic = this.engine.traffic;
		const start = at + (hits || fills?.size ? probeMs : 0);
		if (!work) {
			finish(Math.max(start, this.engine.now));
			return;
		}
		traffic.count(app + '>' + db);
		traffic.leg(packet, app, db, start, start + hop);
		const stay = traffic.stay(packet, db, start + hop, Infinity, Infinity);
		const enqueue = () => this.queries.enqueue(0, work, false, () => {
			const end = this.engine.now + 10;
			traffic.settle(stay, end - work * 10, end);
			traffic.countReply(app + '>' + db);
			traffic.leg(packet, app, db, end, end + hop, true);
			if (cache && fills?.size)
				this.engine.schedule(end + hop, { resume: () => this.refill(cache, fills, at + hop) });
			finish(end + hop);
		}, undefined, () => traffic.settle(stay, this.engine.now, Infinity));
		if (start + hop > this.engine.now) this.engine.schedule(start + hop, { resume: enqueue });
		else enqueue();
	}
	/** Request a fill only after the SQL result reaches the app. The copy
	 * becomes visible and starts ageing on delivery to the cache. */
	private refill(cache: NonNullable<Routes['cache']>, fills: Map<number, number[]>, probed: number) {
		const now = this.engine.now;
		const available = now + hop;
		for (const [author, ids] of fills) {
			const current = () => (this.invalidated.get(author) ?? -Infinity) <= probed;
			if (!current()) continue;
			const packet = {id: ++this.sequence, kind: 'edit', key: author} as const;
			this.engine.traffic.trip(packet, [this.route.app, cache.id], now, cacheMs);
			this.engine.schedule(available, { resume: () => {
				if (!current()) return;
				const copy = {ids, available, expires: available + cache.ttl};
				fill(this.copies, author, copy, available, defaultCachePolicy.entries);
			} });
		}
	}
	private step(at: number) {
		const { queue, worker, db } = this.route;
		const traffic = this.engine.traffic;
		this.workers.finish(at, (job) => {
			this.data.deliver(job.key, job.post);
			this.writes++;
			this.worstLag = Math.max(this.worstLag, at - job.published);
			this.broker.settle(job);
			traffic.end(job.id, at, false);
		});
		const { first, spacing, visitsAfter } = this.load;
		const wave = Math.floor((at - first) / spacing);
		if (wave >= 0 && wave < this.load.writers.length) {
			const offset = at - first - wave * spacing;
			if (!offset) this.publish(this.load.writers[wave], this.load.audiences.length + wave + 1, at);
			if (offset === visitsAfter || (this.load.refreshAfter && offset === visitsAfter + this.load.refreshAfter)) {
				this.eventsDue.push({
					at: at / 1000,
					kind: 'traffic',
					label: this.load.burst === 1 ? 'One reader opens the list' : this.load.burst + ' readers open their lists',
				});
				for (let i = 0; i < this.load.burst; i++) this.visit(i, at, i === this.load.burst - 1);
			}
		}
		if (worker && queue)
			this.workers.dispatch(
				at,
				() => true,
				(job) => {
					traffic.stay(job, queue, job.eligible, at, at);
					traffic.count(queue + '>' + worker);
					traffic.leg(job, queue, worker, at, at + hop);
					traffic.count(worker + '>' + db);
					traffic.leg(job, worker, db, at + hop, at + 2 * hop);
					traffic.stay(job, db, at + 2 * hop, at + 2 * hop, at + this.insertMs);
					return this.insertMs;
				},
			);
		this.queries.step(1);
	}
	*pendingTransfers() {
		for (const transfer of this.transfers.values()) {
			if (transfer.chain.at <= this.engine.now) yield transfer;
		}
	}
	pendingParallel() {
		return this.splits.values();
	}
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
	events() {
		return this.eventsDue.splice(0);
	}
	evidence() {
		return [
			{
				title: 'Last visitor in each group · newest first',
				columns: ['At (ms)', 'Expected IDs', 'Shown IDs', 'Wait (ms)'],
				rows: this.examples,
			},
		];
	}
	metrics() {
		const age = this.broker.jobs.length ? this.engine.now - this.broker.jobs[0].published : 0;
		return {
			'Timely current lists (%)': this.offered ? (100 * this.timely) / this.offered : 0,
			'List writes': this.writes,
			'Peak queue': this.peak,
			...(this.load.program?.index ? { 'Saved rows examined': this.savedRows } : {}),
			...(this.reads ? {
				'Database lookups': this.database, 'Cache hits': this.hits, 'Cache misses': this.misses,
				'Missing stories': this.missing, 'Duplicate IDs': this.duplicates,
			} : {}),
			'Pending updates': this.broker.jobs.length,
			'Longest update (ms)': Math.max(this.worstLag, age),
			'Outdated lists': this.outdated,
			'Lookups per visit': this.offered ? this.lookups / this.offered : 0,
			'Longest visit (ms)': this.longest,
		};
	}
	floor() {
		const traffic = this.engine.traffic;
		return {
			board: this.board,
			traffic,
			flow: traffic.flow,
			replyFlow: traffic.replyFlow,
			queue: (n: { id: string }) =>
				n.id === this.route.queue ? this.broker.depth : n.id === this.route.db ? this.queries.depth(0) : 0,
			condition: () => '',
		};
	}
}
