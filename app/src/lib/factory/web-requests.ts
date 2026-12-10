import { RequestPath, type RequestEquipment, type WebEvent, type ReplyEvent, type Hop, type CacheFill } from './request-path';
export type { WebEvent, Hop } from './request-path';
import type { Connections } from './connections';
import type { Board, Machine } from './topology';
import type { Trace } from './workload';
import { cacheIsLive, cacheLookup, defaultCachePolicy } from './cache-policy';
import { cacheFor, datasetFor, machineDataset, type Records, type StoredRecord } from './records';

type Cable = NonNullable<Trace['path']>[number];
export type CacheItems = Map<string, { record: StoredRecord; dataset: string; expires: number }>;
export type CacheMeter = { hits: number; misses: number; expired: number; evicted: number };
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
	lookup?(trace: Trace, hit: boolean): void;
	commit?(trace: Trace, replay: boolean): void;
}

/** Executes the public request lifecycle for an installed board. Equipment supplies capacity and failures. */
export class WebRequests {
	private readonly path: RequestPath;
	constructor(private readonly equipment: Equipment) {
		this.path = new RequestPath(equipment, {
			processed: (t, n, at, hop) => {
				if (hop.role === 'web') this.forward(t, n, at);
				else if (hop.role === 'lookup') this.lookup(t, n, hop, at);
				else this.store(t, n, hop, at);
			},
			returned: (t, at, event, link) => this.returned(t, at, event, link),
			background: (event, at) => this.background(event, at),
		});
	}
	private targets(n: Machine) { return this.equipment.graph.from(n.id); }
	private fillCache(fill: CacheFill, at: number) {
		const policy = this.equipment.graph.machine(fill.cache)?.cachePolicy ?? defaultCachePolicy;
		const items = this.equipment.cache(fill.cache);
		const key = fill.dataset + '/' + fill.key;
		const meter = this.equipment.cacheMeter(fill.cache);
		for (const [storedKey, item] of items) {
			if (cacheIsLive(item.expires, at)) continue;
			items.delete(storedKey);
			meter.expired++;
		}
		items.delete(key);
		items.set(key, { record: fill.record, dataset: fill.dataset, expires: at + policy.ttl * 1000 });
		while (items.size > policy.entries) {
			items.delete(items.keys().next().value!);
			meter.evicted++;
		}
	}
	dispatch(at: number, event: WebEvent) { this.path.dispatch(at, event); }
	private background(event: Extract<WebEvent, { cable: Cable }>, at: number) {
		const { cable, fill } = event;
		if (at > (event.deadline ?? Infinity) || !this.equipment.graph.installed(cable)) return;
		if (event.kind === 'fill') {
			this.fillCache(fill, at);
			const ack = this.path.transport.transfer(cable, at, event.deadline ?? Infinity, true);
			if (ack !== null) this.equipment.schedule(ack, { kind: 'fillAck', cable, fill });
		} else if (!this.equipment.graph.repliesBlocked(cable.from, cable.to)) this.equipment.replied?.(cable);
	}
	private returned(t: Trace, at: number, event: Pick<ReplyEvent, 'fill' | 'miss'>, link: Cable) {
		if (event.miss) {
			const app = this.equipment.graph.machine(link.from)!;
			t.path!.pop();
			this.routeStore(t, app, at, link.to, link);
			return true;
		}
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
	private access(t: Trace, app: Machine, at: number) {
		const cache = cacheFor(this.targets(app), t.key);
		if (t.kind === 'read' && !t.expectedDataset) {
			const cacheTargets = cache ? this.targets(cache) : undefined;
			const appDataset = datasetFor(app, this.targets(app), this.equipment.board);
			const cacheDataset = cache && (cache.writerId || cacheTargets?.some(n => n.kind === 'primary' || n.kind === 'replica'))
				? datasetFor(cache, cacheTargets ?? [], this.equipment.board) : undefined;
			t.expectedDataset = this.equipment.sharedPublication
				? appDataset ?? cacheDataset : cacheDataset ?? appDataset;
		}
		if (cache && t.kind !== 'edit' && !(t.kind === 'author' && this.equipment.board.authorPrimary)) {
			this.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, reason: 'Look up key ' + t.key });
		} else this.routeStore(t, app, at);
	}
	private lookup(t: Trace, cache: Machine, hop: Hop, at: number) {
		const app = this.equipment.graph.machine(hop.app!);
		if (!app) return this.path.fail(t, at, 'Calling app removed.');
		const source = cache.writerId || this.targets(cache).some(n => n.kind === 'primary' || n.kind === 'replica') ? cache : app;
		const dataset = datasetFor(source, this.targets(source), this.equipment.board);
		const items = this.equipment.cache(cache.id);
		const key = (dataset ?? '') + '/' + t.key;
		const meter = this.equipment.cacheMeter(cache.id);
		while (items.size > (cache.cachePolicy ?? defaultCachePolicy).entries) {
			items.delete(items.keys().next().value!);
			meter.evicted++;
		}
		const legacyKey = '/' + t.key;
		const item = items.get(key) ?? items.get(legacyKey);
		if (item && !item.dataset && dataset) {
			items.delete(legacyKey);
			item.dataset = dataset;
			items.set(key, item);
		}
		t.cacheLookup = item ? cacheLookup(at, item.expires, item.record.version) : { outcome: 'cold' };
		if (item && t.cacheLookup.outcome === 'hit') {
			meter.hits++;
			items.delete(key); items.set(key, item);
			t.version = item.record.version; t.headline = item.record.headline; t.dataset = item.dataset;
			t.steps.at(-1)!.operation = 'Cache hit · key ' + t.key;
			this.equipment.lookup?.(t, true);
			this.path.reply(t, at);
		} else {
			meter.misses++;
			if (item) {
				items.delete(key);
				meter.expired++;
			}
			t.steps.at(-1)!.operation = t.cacheLookup.outcome === 'expired'
				? 'Cache miss · expired key ' + t.key : 'Cache miss · key ' + t.key;
			this.equipment.lookup?.(t, false);
			if (source === app) this.path.reply(t, at, undefined, true);
			else this.routeStore(t, cache, at, cache.id);
		}
	}
	private routeStore(t: Trace, source: Machine, at: number, cache?: string, aside?: Cable) {
		const targets = this.targets(source);
		this.equipment.advanceRecords(at);
		const db = this.equipment.records.target(source, targets, this.equipment.board, t.kind, t.key, t.id, {dataset: t.expectedDataset, version:t.expected});
		if (!db) {
			const reason = t.kind === 'edit' && targets.some(n => n.kind === 'replica') ? 'Read-only replica. No connected writer.'
				: 'No source for key ' + t.key + ' from ' + source.label + '.';
			return this.path.reject(t, at, reason);
		}
		this.path.hop(t, source, db, at, { role: 'store', cache, aside, reason: t.kind === 'edit' ? 'Commit edit to writer' : db.kind === 'replica' ? 'Read selected replica' : 'Read configured writer' });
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
