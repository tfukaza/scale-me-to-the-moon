import { RequestPath, type RequestEquipment, type WebEvent, type ReplyEvent, type Hop, type CacheFill, type BufferedWrite } from './request-path';
export type { WebEvent, Hop, BufferedWrite } from './request-path';
import type { Connections } from './connections';
import { cacheWrites, defaultFlushMs, isPooler, readsThrough, type Board, type Machine } from './topology';
import type { Trace } from './workload';
import { cacheIsLive, cacheLookup, defaultCachePolicy } from './cache-policy';
import { cacheFor, datasetFor, machineDataset, writerFor, type Records, type StoredRecord } from './records';

type Cable = NonNullable<Trace['path']>[number];
export type CacheItems = Map<string, { record: StoredRecord; dataset: string; expires: number }>;
export type CacheMeter = { hits: number; misses: number; expired: number; evicted: number; invalidated?: number };
/** Edits a write-behind cache has acknowledged and not yet written, keyed like its copies (`dataset/key`). */
export type WriteBuffer = Map<string, BufferedWrite>;
type Background = Extract<WebEvent, { cable: Cable }>;
export type WriteReceipt = { dataset: string; key: number; record: StoredRecord };

interface Equipment extends RequestEquipment {
	board: Board;
	records: Records;
	receipts: Map<string, WriteReceipt>;
	sharedPublication: boolean;
	route(at: number): Connections;
	cursor(id: string): number;
	cache(id: string): CacheItems;
	cacheMeter(id: string): CacheMeter;
	advanceRecords(at: number): void;
	lookup?(trace: Trace, hit: boolean, cache: string, at: number): void;
	commit?(trace: Trace, replay: boolean): void;
	/** The write buffer of a write-behind cache. Without it, write-behind edits are refused. */
	writeBuffer?(id: string): WriteBuffer;
	invalidated?(cache: string, at: number): void;
	/** Buffered edits that will never reach the database: the cache went down or lost its route. */
	lost?(cache: string, writes: readonly BufferedWrite[], at: number): void;
}

/** Executes the public request lifecycle for an installed board. Equipment supplies capacity and failures. */
export class WebRequests {
	private readonly path: RequestPath;
	constructor(private readonly equipment: Equipment) {
		this.path = new RequestPath(equipment, {
			processed: (t, n, at, hop) => {
				if (hop.role === 'web') this.forward(t, n, at);
				else if (hop.role === 'lookup') this.lookup(t, n, hop, at);
				else if (hop.role === 'pool') this.pass(t, n, hop, at);
				else this.store(t, n, hop, at);
			},
			returned: (t, at, event, link) => this.returned(t, at, event, link),
			background: (event, at) => this.background(event, at),
		});
	}
	private targets(n: Machine) { return this.equipment.graph.from(n.id); }
	/**
	 * Data stores a machine can query: its direct outputs, with each connection pooler replaced by the
	 * stores behind it. Allocates only when a pooler is connected.
	 */
	private stores(n: Machine): readonly Machine[] {
		const direct = this.targets(n);
		if (!direct.some(isPooler)) return direct;
		const reachable: Machine[] = [];
		for (const target of direct) {
			if (!isPooler(target)) reachable.push(target);
			else for (const store of this.targets(target)) if (!reachable.includes(store)) reachable.push(store);
		}
		return reachable;
	}
	/** Carries a query on through the pooler to the store chosen when it left the caller. */
	private pass(t: Trace, pooler: Machine, hop: Hop, at: number) {
		const db = hop.store ? this.equipment.graph.machine(hop.store) : undefined;
		if (!db || !this.targets(pooler).includes(db)) return this.path.reject(t, at, pooler.label + ' lost its connection to the database.');
		this.path.hop(t, pooler, db, at, { role: 'store', via: pooler.id, cache: hop.cache, aside: hop.aside, reason: hop.reason });
	}
	/** A read-through cache cabled to a database fetches its own misses; any other cache is filled by its caller. */
	private selfFetching(cache: Machine) {
		return readsThrough(cache) && (!!cache.writerId || this.stores(cache).some(n => n.kind === 'primary' || n.kind === 'replica'));
	}
	private fillCache(fill: CacheFill, at: number) {
		this.storeCopy(fill.cache, fill.dataset, fill.key, fill.record, at);
	}
	private storeCopy(cache: string, dataset: string, recordKey: number, record: StoredRecord, at: number) {
		const policy = this.equipment.graph.machine(cache)?.cachePolicy ?? defaultCachePolicy;
		const items = this.equipment.cache(cache);
		const key = dataset + '/' + recordKey;
		const meter = this.equipment.cacheMeter(cache);
		for (const [storedKey, item] of items) {
			if (cacheIsLive(item.expires, at)) continue;
			items.delete(storedKey);
			meter.expired++;
		}
		items.delete(key);
		items.set(key, { record, dataset, expires: at + policy.ttl * 1000 });
		while (items.size > policy.entries) {
			items.delete(items.keys().next().value!);
			meter.evicted++;
		}
	}
	dispatch(at: number, event: WebEvent) { this.path.dispatch(at, event); }
	private background(event: Background, at: number) {
		if (event.kind === 'flush') return this.flushed(event, at);
		const { cable, fill } = event;
		if (at > (event.deadline ?? Infinity) || !this.equipment.graph.installed(cable)) return;
		if (event.kind === 'fill') {
			this.fillCache(fill, at);
			const ack = this.path.transport.transfer(cable, at, event.deadline ?? Infinity, true);
			if (ack !== null) this.equipment.schedule(ack, { kind: 'fillAck', cable, fill });
		} else if (event.kind === 'evict') {
			if (!this.equipment.online(fill.cache, at)) return;
			this.equipment.cache(fill.cache).delete(fill.dataset + '/' + fill.key);
			const meter = this.equipment.cacheMeter(fill.cache);
			meter.invalidated = (meter.invalidated ?? 0) + 1;
			this.equipment.invalidated?.(fill.cache, at);
		} else if (!this.equipment.graph.repliesBlocked(cable.from, cable.to)) this.equipment.replied?.(cable);
	}
	/** Sends `event` over `cable`; false when the cable cannot take it. */
	private send(cable: Cable, at: number, event: (cable: Cable) => Background, deadline = Infinity) {
		const arrives = this.path.transport.transfer(cable, at, deadline);
		if (arrives === null) return false;
		this.equipment.sent?.(cable.from + '>' + cable.to);
		this.equipment.schedule(arrives, event(cable));
		return true;
	}
	/** The next machine toward database `writer`: the database itself or a pooler in front of it. */
	private towards(from: Machine, writer: string) {
		const targets = this.targets(from);
		return targets.find(n => n.id === writer) ?? targets.find(n => isPooler(n) && this.targets(n).some(m => m.id === writer));
	}
	/** Writes the buffered edits of every write-behind cache whose flush interval ends at `at`. */
	flushDue(at: number) {
		for (const cache of this.equipment.board.nodes)
			if (cacheWrites(cache) === 'behind' && at % (cache.flushMs ?? defaultFlushMs) === 0) this.flush(cache, at);
	}
	/** Sends each buffered edit of `cache` to its database. Repeated edits of a record were coalesced on arrival. */
	flush(cache: Machine, at: number) {
		const buffer = this.equipment.writeBuffer?.(cache.id);
		if (!buffer?.size || !this.equipment.online(cache.id, at)) return;
		for (const [key, write] of buffer) {
			const next = this.towards(cache, write.writer);
			if (next && this.send(this.equipment.graph.hop(cache.id, next.id), at, cable => ({ kind: 'flush', write, cache: cache.id, cable })))
				buffer.delete(key);
		}
	}
	private flushed(event: Extract<WebEvent, { kind: 'flush' }>, at: number) {
		const { write, cable } = event;
		const node = this.equipment.graph.machine(cable.to);
		const delivered = !!node && this.equipment.graph.installed(cable) && this.equipment.online(node.id, at);
		if (delivered && isPooler(node)) {
			const next = this.towards(node, write.writer);
			if (next && this.send(this.equipment.graph.hop(node.id, next.id), at, onward => ({ ...event, cable: onward }))) return;
		} else if (delivered && node.id === write.writer && node.kind === 'primary') {
			this.equipment.advanceRecords(at);
			this.equipment.records.put(write.writer, write.key, write.record, at);
			return;
		}
		// Undelivered: a running cache keeps the edit for its next flush unless a newer edit replaced it.
		const buffer = this.equipment.graph.machine(event.cache) && this.equipment.online(event.cache, at)
			? this.equipment.writeBuffer?.(event.cache) : undefined;
		if (!buffer) return this.equipment.lost?.(event.cache, [write], at);
		const key = write.dataset + '/' + write.key;
		const newer = buffer.get(key);
		if (!newer || newer.record.version < write.record.version) buffer.set(key, write);
	}
	/**
	 * A cache that goes down keeps nothing in memory: its copies are gone, and so are the edits it accepted
	 * but had not written. Returns those lost edits.
	 */
	crash(cache: string): BufferedWrite[] {
		this.equipment.cache(cache).clear();
		const buffer = this.equipment.writeBuffer?.(cache);
		if (!buffer?.size) return [];
		const lost = [...buffer.values()];
		buffer.clear();
		return lost;
	}
	private returned(t: Trace, at: number, event: Pick<ReplyEvent, 'fill' | 'miss'>, link: Cable) {
		if (event.miss) {
			const app = this.equipment.graph.machine(link.from)!;
			t.path!.pop();
			this.routeStore(t, app, at, link.to, link);
			return true;
		}
		if (t.kind === 'edit' && t.committed && !t.failure && this.afterCommit(t, at, link)) return true;
		const fill = event.fill;
		if (!fill || t.failure) return false;
		if (fill.aside?.from === link.from) {
			const deadline = this.equipment.deadline(t);
			const arrives = this.path.transport.transfer(fill.aside, at, deadline);
			if (arrives !== null) {
				this.equipment.sent?.(fill.aside.from + '>' + fill.aside.to);
				this.equipment.schedule(arrives, { kind: 'fill', cable: fill.aside, fill, deadline });
			}
		} else if (fill.cache === link.from) this.fillCache(fill, at);
		return false;
	}
	/**
	 * Runs at the app when a committed edit's reply comes back from the database. The app updates or deletes the
	 * key's cached copy as that cache's write policy says. Returns true when the reply waits for the cache.
	 */
	private afterCommit(t: Trace, at: number, link: Cable) {
		const app = this.equipment.graph.machine(link.from);
		if (app?.kind !== 'app' || !t.dataset) return false;
		const cache = cacheFor(this.targets(app), t.key);
		if (!cache || cache.id === link.to) return false;
		const writes = cacheWrites(cache);
		if (writes === 'invalidate') {
			// Like a Redis DEL after the commit: the reply does not wait for it.
			const fill = { cache: cache.id, dataset: t.dataset, key: t.key, record: { version: t.version } };
			this.send(this.equipment.graph.hop(app.id, cache.id), at, cable => ({ kind: 'evict', cable, fill }));
			return false;
		}
		if (writes !== 'through' || this.selfFetching(cache)) return false;
		// Write-through from the app: SET the committed record, then acknowledge the edit.
		t.path!.length = t.path!.lastIndexOf(link);
		this.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, reason: 'Update cached key ' + t.key });
		return true;
	}
	/** An edit that reaches a cache: a write-through SET, a write through the cache to its database, or a write-behind. */
	private cacheWrite(t: Trace, cache: Machine, at: number) {
		if (t.committed) {
			this.storeCopy(cache.id, t.dataset!, t.key, { version: t.version, headline: t.headline }, at);
			t.steps.at(-1)!.operation = 'Cache set · key ' + t.key;
			return this.path.reply(t, at);
		}
		if (cacheWrites(cache) === 'through') return this.routeStore(t, cache, at, cache.id);
		const writer = writerFor(cache, this.stores(cache));
		const buffer = this.equipment.writeBuffer?.(cache.id);
		if (!writer || !buffer)
			return this.path.reject(t, at, cache.label + ' writes edits behind but has no cable to a primary database to write them to.');
		const dataset = machineDataset(writer, this.equipment.board) ?? writer.id;
		const receipt = t.idempotencyKey ? this.equipment.receipts.get(t.idempotencyKey) : undefined;
		const record = receipt?.record ?? { version: this.equipment.records.reserveVersion(writer.id, t.key), headline: t.headline };
		if (!receipt) {
			buffer.set(dataset + '/' + t.key, { writer: writer.id, dataset, key: t.key, record, since: at });
			if (t.idempotencyKey) this.equipment.receipts.set(t.idempotencyKey, { dataset: writer.id, key: t.key, record });
		}
		this.storeCopy(cache.id, dataset, t.key, record, at);
		t.dataset = dataset;
		t.committed = true;
		t.version = record.version;
		t.headline = record.headline;
		t.steps.at(-1)!.operation = 'Buffered edit · key ' + t.key;
		this.equipment.commit?.(t, !!receipt);
		this.path.reply(t, at);
	}
	private access(t: Trace, app: Machine, at: number) {
		const cache = cacheFor(this.targets(app), t.key);
		if (t.kind === 'read' && !t.expectedDataset) {
			const cacheTargets = cache ? this.stores(cache) : undefined;
			const appDataset = datasetFor(app, this.stores(app), this.equipment.board);
			const cacheDataset = cache && this.selfFetching(cache)
				? datasetFor(cache, cacheTargets ?? [], this.equipment.board) : undefined;
			t.expectedDataset = this.equipment.sharedPublication
				? appDataset ?? cacheDataset : cacheDataset ?? appDataset;
		}
		if (cache && t.kind === 'edit') {
			const writes = cacheWrites(cache);
			if (writes === 'behind' || (writes === 'through' && this.selfFetching(cache)))
				return this.path.hop(t, app, cache, at, { role: 'lookup', app: app.id,
					reason: (writes === 'behind' ? 'Write edit to cache · key ' : 'Write edit through cache · key ') + t.key });
		}
		if (cache && t.kind !== 'edit' && !(t.kind === 'author' && this.equipment.board.authorPrimary)) {
			this.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, reason: 'Look up key ' + t.key });
		} else this.routeStore(t, app, at);
	}
	private lookup(t: Trace, cache: Machine, hop: Hop, at: number) {
		const app = this.equipment.graph.machine(hop.app!);
		if (!app) return this.path.fail(t, at, 'Calling app removed.');
		if (t.kind === 'edit') return this.cacheWrite(t, cache, at);
		// A read-through cache fetches its own misses; otherwise the calling app queries its store (cache-aside).
		const source = this.selfFetching(cache) ? cache : app;
		const dataset = datasetFor(source, this.stores(source), this.equipment.board);
		const items = this.equipment.cache(cache.id);
		const key = (dataset ?? '') + '/' + t.key;
		const meter = this.equipment.cacheMeter(cache.id);
		while (items.size > (cache.cachePolicy ?? defaultCachePolicy).entries) {
			items.delete(items.keys().next().value!);
			meter.evicted++;
		}
		const legacyKey = '/' + t.key;
		// A write-behind cache always serves the edits it has not written yet, even if their copy was evicted.
		const buffered = this.equipment.writeBuffer?.(cache.id).get(key);
		const held = items.get(key);
		if (buffered && (!held || !cacheIsLive(held.expires, at) || held.record.version < buffered.record.version))
			this.storeCopy(cache.id, buffered.dataset, t.key, buffered.record, at);
		const item = items.get(key) ?? items.get(legacyKey);
		if (item && !item.dataset && dataset) {
			items.delete(legacyKey);
			item.dataset = dataset;
			items.set(key, item);
		}
		t.cacheLookup = item ? cacheLookup(at, item.expires, item.record.version) : { outcome: 'cold' };
		if (item && t.cacheLookup.outcome === 'hit') {
			meter.hits++;
			if (cache.cachePolicy?.eviction !== 'fifo') { items.delete(key); items.set(key, item); }
			t.version = item.record.version; t.headline = item.record.headline; t.dataset = item.dataset;
			t.steps.at(-1)!.operation = 'Cache hit · key ' + t.key;
			this.equipment.lookup?.(t, true, cache.id, at);
			this.path.reply(t, at);
		} else {
			meter.misses++;
			if (item) {
				items.delete(key);
				meter.expired++;
			}
			t.steps.at(-1)!.operation = t.cacheLookup.outcome === 'expired'
				? 'Cache miss · expired key ' + t.key : 'Cache miss · key ' + t.key;
			this.equipment.lookup?.(t, false, cache.id, at);
			if (source === app) this.path.reply(t, at, undefined, true);
			else this.routeStore(t, cache, at, cache.id);
		}
	}
	private routeStore(t: Trace, source: Machine, at: number, cache?: string, aside?: Cable) {
		const targets = this.stores(source);
		this.equipment.advanceRecords(at);
		const db = this.equipment.records.target(source, targets, this.equipment.board, t.kind, t.key, t.id, {dataset: t.expectedDataset, version:t.expected});
		if (!db) {
			const aside = cache ? this.equipment.graph.machine(cache) : undefined;
			const reason = t.kind === 'edit' && targets.some(n => n.kind === 'replica') ? 'Read-only replica. No connected writer.'
				: aside && !readsThrough(aside) && source.kind === 'app'
					? aside.label + ' missed key ' + t.key + ' and ' + source.label + ' has no database cable. ' + aside.label + ' does not fetch from a database on its own.'
					: 'No source for key ' + t.key + ' from ' + source.label + '.';
			return this.path.reject(t, at, reason);
		}
		const reason = t.kind === 'edit' ? 'Commit edit to writer' : db.kind === 'replica' ? 'Read selected replica' : 'Read configured writer';
		// A store reached only through a pooler is queried on one of the pooler's connections.
		const pooler = this.targets(source).includes(db) ? undefined
			: this.targets(source).find(target => isPooler(target) && this.targets(target).includes(db));
		if (pooler) this.path.hop(t, source, pooler, at, { role: 'pool', store: db.id, cache, aside, reason });
		else this.path.hop(t, source, db, at, { role: 'store', via: source.id, cache, aside, reason });
	}
	private store(t: Trace, db: Machine, hop: Hop, at: number) {
		this.equipment.advanceRecords(at);
		t.dataset = machineDataset(db, this.equipment.board);
		let record: StoredRecord | undefined;
		if (t.kind === 'edit') {
			if (db.kind !== 'primary') return this.path.reject(t, at, 'Former writer fenced before commit.');
			const receipt = t.idempotencyKey ? this.equipment.receipts.get(t.idempotencyKey) : undefined;
			if (receipt && (receipt.dataset !== db.id || receipt.key !== t.key))
				return this.path.reject(t, at, 'Retry key belongs to a different record.');
			record = receipt?.record ?? this.equipment.records.write(db.id, t.key, at, t.headline);
			if (t.idempotencyKey) this.equipment.receipts.set(t.idempotencyKey, {dataset: db.id, key: t.key, record});
			t.committed = true;
			t.version = record.version;
			this.equipment.commit?.(t, !!receipt);
		} else record = this.equipment.records.read(db, t.key);
		if (!record) return this.path.reject(t, at, 'Replica is initializing.');
		t.version = record.version; t.headline = record.headline;
		if (t.kind === 'author' && this.equipment.board.authorPrimary && t.expectedDataset && t.expectedDataset !== t.dataset)
			return this.path.reject(t, at, 'Connected writer belongs to another dataset.');
		this.path.reply(t, at, hop.cache && t.dataset ? { cache: hop.cache, aside: hop.aside, dataset: t.dataset, key: t.key, record } : undefined);
	}
	forward(t: Trace, node: Machine, at: number) {
		if (node.kind === 'app') return this.access(t, node, at);
		const graph = this.equipment.route(at);
		const next = graph.forward(node.id, this.equipment.cursor(node.id));
		if (next) return this.path.hop(t, node, next, at, {role:'web', reason: 'Forward web request'});
		t.status = 503;
		t.failure = 'No eligible web target at ' + node.label + '. ' + graph.diagnostics(node.id).join(' ');
		this.path.reply(t, at);
	}
}
