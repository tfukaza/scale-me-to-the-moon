import { diskPressureSlowdown } from './incidents';
import { reserveService, type WorkerBudget } from './machine-service';
import type { Traffic } from '../game/traffic';
import { SimulationWorld, type WorldEvent } from '../game/world';
import { defaultCachePolicy } from './cache-policy';
import { storageRecovery } from './components/storage-recovery';
import type { WebEvent, Hop, BufferedWrite } from './request-path';
import type { CacheItems, CacheMeter, WriteBuffer } from '../game/engine/kernel';
import { Stations } from '../game/engine/stations';
import { webStation } from '../game/stations';
import { RequestLinks, type RequestLink } from './request-links';
import { Connections } from './connections';
import { machines, serviceCapacity, type Board, type Machine } from './topology';
import type { WorldIncident } from './world-events';
import { newPool, beginPoolSecond, type DatabasePool } from './database-pool';
import { Records, newStorage, type StorageState } from './records';
import { type Trace } from './workload';
import { recordTiming, type TimingHistogram } from './scorecard';

type Cable = NonNullable<Trace['path']>[number];
interface WebJob {
	trace: Trace;
	catalog: boolean;
	app?: string;
	cache?: string;
	wire?: Cable;
	aside?: Cable;
}
type LegacyEvent = { kind: 'arrive' | 'database' | 'reply' | 'replyArrival' | 'fill' | 'start'; job: WebJob; node: string; index?: number; miss?: boolean };
type OfferEvent = { kind: 'offer'; trace: Trace; node: string };
type NetworkEvent = WebEvent | OfferEvent;
export interface RecordCopy {
	key: number;
	version: number;
	expires: number;
	dataset?: string;
}
export interface NetworkMemory {
	caches: Record<string, RecordCopy[]>;
	pools: Record<string, DatabasePool>;
	/** Edits each write-behind cache has acknowledged and not yet written. */
	unwritten?: Record<string, BufferedWrite[]>;
	/** Acknowledged edits lost with a cache before they reached the database. */
	lostWrites?: number;
	wires: Record<string, RequestLink>;
	storage?: StorageState;
	scheduled?: WorldEvent<NetworkEvent | LegacyEvent>[];
	forwardedByNode?: Record<string, number>;
	lastTrace?: Trace;
	lastFailedRead?: Trace;
	lastStaleRead?: Trace;
	version: number;
	replicaVersion: number;
	replicateAt: number;
}
export const emptyNetwork = (): NetworkMemory => ({
	caches: {},
	pools: {},
	wires: {},
	version: 1,
	replicaVersion: 1,
	replicateAt: -1,
});
/** Per-second service budgets. Requests exceeding a node's budget miss this interval's deadline. */
export class NetworkSecond {
	blocked: Record<string, number> = {};
	private readonly budgets = new Map<string, WorkerBudget>();
	private readonly forwardedByNode: Record<string, number>;

	private client: Machine | undefined;
	readonly links: RequestLinks;
	private readonly web: Stations;
	private readonly cacheItems = new Map<string, CacheItems>();
	private readonly meters = new Map<string, CacheMeter>();
	private readonly buffers = new Map<string, WriteBuffer>();
	private records: Records;
	private readonly world: SimulationWorld<NetworkMemory, NetworkEvent | LegacyEvent, Trace | undefined>;
	private online = true;
	private onRead?: (at: number) => void;
	readonly delivered = { reads: 0, shop: 0, fresh: 0, previousReads: 0, previousShop: 0, stale: 0, failed: 0, failedShop: 0 };

	constructor(
		private board: Board,
		private memory: NetworkMemory,
		private time: number,
		private incident: WorldIncident | null,
		webSlots: ReadonlyMap<string, number>,
		private routes = new Connections(board, incident),
		private responseTiming?: TimingHistogram,
		private faultWindow?: { start: number; end: number; replies: number; lateReplies?: number },
		private readonly traffic?: Traffic,
	) {
		this.world = new SimulationWorld({
			initial: () => memory,
			handle: (_, event, world) => this.dispatch(world.timeMs, event),
			view: state => state.lastTrace,
		}, { timeMs: time * 1000, nextId: 1, randomState: 0, data: memory, events: memory.scheduled ??= [] });
		this.forwardedByNode = memory.forwardedByNode ??= {};
		const legacy = !memory.storage;
		this.records = new Records(memory.storage ??= newStorage());
		const first = board.nodes.find(n => n.kind === 'primary');
		if (legacy && first && memory.version > 1) {
			this.records.seed(first.id, 0, { version: memory.replicaVersion });
			if (memory.replicaVersion < memory.version) {
				const record = { version: memory.version };
				memory.storage.databases[first.id].records[0] = record;
				memory.storage.pending.push({source: first.id, key: 0, record, due: memory.replicateAt * 1000});
			}
		}
		this.links = new RequestLinks(board, memory.wires, (time + 1) * 1000);
		this.web = new Stations({
			board, graph: routes, links: this.links, records: this.records, receipts: new Map(), traffic,
			sharedPublication: false, route: () => routes,
			cursor: id => {
				const cursor = this.forwardedByNode[id] ?? 0;
				this.forwardedByNode[id] = cursor + 1;
				return cursor;
			},
			cache: id => this.cache(id), cacheMeter: id => {
				let meter = this.meters.get(id);
				if (!meter) this.meters.set(id, meter = { hits: 0, misses: 0, expired: 0, evicted: 0 });
				return meter;
			},
			advanceRecords: at => this.advanceReplication(at),
			online: id => incident?.target !== id || !(incident.kind === 'device-down' || incident.kind === 'app-outage' ||
				(incident.kind === 'storage-restart' && !storageRecovery(time - incident.start).index)),
			deadline: trace => trace.start + 1000,
			process: (trace, node, at, hop) => this.process(trace, node, at, hop),
			schedule: (at, e) => this.world.schedule(at, e),
			finish: (trace, at, ok) => this.finish(trace, at, ok),
			lookup: (trace, hit) => { trace.steps.at(-1)!.operation = hit ? 'Cache hit' : 'Cache miss'; },
			writeBuffer: id => this.writeBuffer(id),
			lost: (_, writes) => { memory.lostWrites = (memory.lostWrites ?? 0) + writes.length; },
		}, webStation);
		this.advanceReplication(time * 1000);
		// A cache that is down restarts empty: its copies and any unwritten edits are gone.
		for (const n of board.nodes) if (incident?.target === n.id && incident.kind === 'device-down') this.web.powerLost(n, time * 1000);
		for (const id in memory.unwritten ?? {}) if (!board.nodes.some(n => n.id === id)) {
			memory.lostWrites = (memory.lostWrites ?? 0) + memory.unwritten![id].length;
			delete memory.unwritten![id];
		}
		this.web.wake(time * 1000);
		this.client = board.nodes.find((n) => n.kind === 'client');
		for (const n of board.nodes) {
			if (n.kind === 'cache') {
				const entries = memory.caches[n.id];
				const limit = (n.cachePolicy ?? defaultCachePolicy).entries;
				if (entries && entries.length > limit) entries.splice(0, entries.length - limit);
			}
			if (n.kind === 'primary' || n.kind === 'replica')
				beginPoolSecond((memory.pools[n.id] ??= newPool()), time * 1000);
			let cap = serviceCapacity(n);
			if (n.kind === 'app')
				cap = Math.min(cap, (webSlots.get(n.id) ?? 0) * machines.app.capacity);
			if (incident?.target === n.id) {
				if (incident.kind === 'storage-restart')
					cap = storageRecovery(time - incident.start).index ? cap : 0;
				else if (incident.kind === 'disk-pressure') cap /= diskPressureSlowdown;
				else if (incident.kind === 'app-outage' || incident.kind === 'device-down') cap = 0;
			}
			this.budgets.set(n.id, { remaining: Math.floor(cap) });
		}
	}
	get timeMs() { return this.world.timeMs; }
	admit(key: number, sequence: number, op: Trace['kind'], offset: number, catalog = false) {
		const start = this.time * 1000 + offset;
		const trace: Trace = { catalog, id:sequence, kind:op, key, start, steps:[], version:0, expected:1, ok:false, ms:0, path:[] };
		this.world.schedule(start, {kind:'offer', trace, node:this.client?.id ?? ''});
	}
	advance(until: number, online: boolean, onRead?: (at: number) => void) {
		this.online = online;
		this.onRead = onRead;
		if (until < (this.time + 1) * 1000) {
			this.world.advanceTo(until);
			return;
		}
		this.world.advanceBefore(until);
		for (const [id, items] of this.cacheItems) {
			const entries = this.memory.caches[id] ??= [];
			entries.length = 0;
			for (const [key, item] of items) entries.push({ key: Number(key.slice(key.lastIndexOf('/') + 1)),
				version: item.record.version, dataset: item.dataset, expires: item.expires / 1000 });
		}
		for (const [id, buffer] of this.buffers) (this.memory.unwritten ??= {})[id] = [...buffer.values()];
	}
	private writeBuffer(id: string): WriteBuffer {
		let buffer = this.buffers.get(id);
		if (buffer) return buffer;
		buffer = new Map((this.memory.unwritten?.[id] ?? []).map(write => [write.dataset + '/' + write.key, write]));
		this.buffers.set(id, buffer);
		return buffer;
	}
	finishSecond(online = true) {
		this.advance((this.time + 1) * 1000, online);
		return this.delivered;
	}
	private cache(id: string): CacheItems {
		let items = this.cacheItems.get(id);
		if (items) return items;
		items = new Map();
		for (const entry of this.memory.caches[id] ?? []) items.set((entry.dataset ?? '') + '/' + entry.key,
			{ record: { version: entry.version }, dataset: entry.dataset ?? '', expires: entry.expires * 1000 });
		this.cacheItems.set(id, items);
		return items;
	}
	private finish(t: Trace, at: number, ok: boolean) {
		t.ms = Math.round(at - t.start);
		t.ok = ok && this.online;
		if (ok && !this.online) t.failure = 'Public service offline.';
		this.records.observeReply(t);
		if (!t.ok) {
			if (t.kind === 'read') {
				this.delivered.failed++;
				if (t.catalog) this.delivered.failedShop++;
				this.memory.lastFailedRead = t;
			}
			this.memory.lastTrace = t;
			return;
		}
		if (!this.memory.lastTrace || t.kind !== 'read' || t.id % 31 === 0) this.memory.lastTrace = t;
		if (t.kind === 'edit') {
			const author: Trace = {id:t.id, key:t.key, kind:'author', start:at, steps:[], path:[], expectedDataset:t.dataset,
				expected:t.version, version:0, ms:0, ok:false};
			this.world.schedule(at, { kind: 'offer', trace: author, node: this.client?.id ?? '' });
		} else if (t.kind === 'author') {
			if (t.dataset === t.expectedDataset && t.version >= t.expected) this.delivered.fresh++;
		} else {
			if (this.responseTiming) recordTiming(this.responseTiming, t.ms);
			if (t.stale) {
				this.delivered.stale++;
				this.memory.lastStaleRead = t;
			}
			this.onRead?.(at);
			this.delivered.reads++;
			const fault = this.faultWindow;
			if (fault && t.start >= fault.start * 1000 && t.start < fault.end * 1000) {
				if (at <= fault.end * 1000) fault.replies++;
				else fault.lateReplies = (fault.lateReplies ?? 0) + 1;
			}
			if (t.catalog) this.delivered.shop++;
			if (Math.floor(t.start / 60000) < Math.floor(this.time / 60)) {
				this.delivered.previousReads++; if (t.catalog) this.delivered.previousShop++;
			}
		}
	}
	private process(trace: Trace, node: Machine, at: number, hop: Hop) {
		const slot = reserveService({ workers: this.budgets.get(node.id), pool: this.memory.pools[node.id] },
			at, serviceCapacity(node), trace.start + 1000, node.level);
		if (typeof slot === 'string')
			return this.rejectCapacity(trace, node, at, node.label + (slot === 'pool' ? ' connection wait exceeded 150 ms.' : ' has no available capacity.'));
		trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(slot.start - at), operation: hop.reason });
		this.world.schedule(slot.end, { kind: 'processed', trace, hop });
	}
	private rejectCapacity(t: Trace, n: Machine, at: number, reason: string) {
		this.blocked[n.id] = (this.blocked[n.id] ?? 0) + 1;
		t.failure = reason;
		this.finish(t, at, false);
	}
	private dispatch(at: number, saved: NetworkEvent | LegacyEvent) {
		const event = 'job' in saved ? this.restoreEvent(saved) : saved;
		if (!event) return;
		if (event.kind !== 'offer') return this.web.dispatch(at, event);
		const t = event.trace;
		if (t.kind === 'read') this.records.trackRead(t);
		const n = this.routes.machine(event.node);
		if (!n) {
			t.failure = 'Destination removed.';
			return this.finish(t, at, false);
		}
		t.steps.push({ name: n.label, node: n.id, kind: n.kind, wait: 0, operation: t.kind });
		this.web.enter(t, n, at);
	}
	/** Convert pending jobs from earlier Sandbox saves at the delivery boundary. */
	private restoreEvent(event: LegacyEvent): NetworkEvent | undefined {
		const { job, node } = event, { trace, cache, aside } = job;
		trace.catalog = job.catalog;
		if (event.kind === 'start') return { kind: 'offer', trace, node };
		const fill = cache && trace.dataset ? { cache, dataset: trace.dataset, key: trace.key,
			record: { version: trace.version, headline: trace.headline }, aside } : undefined;
		if (event.kind === 'fill') return fill && aside ? { kind: 'fill', cable: aside, fill, deadline: trace.start + 1000 } : undefined;
		if (event.kind === 'reply' || event.kind === 'replyArrival')
			return { kind: event.kind === 'reply' ? 'sendReply' : 'reply', trace, index: event.index!, fill, miss: event.miss };
		const dest = this.routes.machine(node);
		const role = event.kind === 'database' || dest?.kind === 'primary' || dest?.kind === 'replica' ? 'store'
			: dest?.kind === 'cache' ? 'lookup' : 'web';
		return { kind: event.kind === 'database' ? 'processed' : 'arrival', trace,
			hop: { node, role, app: job.app, cache, aside, reason: trace.kind } };
	}
	private advanceReplication(at: number) {
		const incident = this.incident;
		const offlineSource = incident?.kind === 'device-down' ? incident.target : incident?.kind === 'storage-restart' &&
			!storageRecovery(this.time - incident.start).index ? incident.target : undefined;
		this.records.advance(at, this.board, incident?.wireId, offlineSource, this.sendReplication);
	}
	private sendReplication = (source: string, target: string, at: number) => {
		const end = this.links.send(source, target, at, at + 5000);
		if (end !== null) this.traffic?.leg(this.traffic.background(), source, target, at, end);
		return end;
	};
}
