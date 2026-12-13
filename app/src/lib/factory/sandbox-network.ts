import { diskPressureSlowdown } from './incidents';
import { reserveService, type WorkerBudget } from './machine-service';
import type { Traffic } from '../game/traffic';
import { Engine } from '../game/engine/engine';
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
import { ConnectionPool, defaultLimit, defaultPoolWaitMs, type SavedConnectionPool } from './connection-pool';
import { Records, newStorage, type StorageState } from './records';
import { type Trace } from './workload';
import { recordTiming, type TimingHistogram } from './scorecard';

type OfferEvent = { kind: 'offer'; trace: Trace; node: string };
/** What a network schedules on the engine that hosts it: a request entering, or a step of one already inside. */
export type NetworkEvent = WebEvent | OfferEvent;
export interface RecordCopy {
	key: number;
	version: number;
	/** In simulated seconds, for display. */
	expires: number;
	/** The same moment exactly, in simulated ms. */
	expiresMs?: number;
	dataset?: string;
}
/** The second under way on a network: what each machine has left of its grant, and what has been delivered. */
export interface NetworkProgress {
	/** `cap - remaining` is what the machine has spent; `remaining` is below zero after a grant shrank under it. */
	budgets: Record<string, { cap: number; remaining: number }>;
	delivered: NetworkTally;
	blocked: Record<string, number>;
}
export interface NetworkMemory {
	caches: Record<string, RecordCopy[]>;
	pools: Record<string, SavedConnectionPool>;
	/** The connection limit the player set on a database. One without takes the default for its level. */
	poolLimits: Record<string, number>;
	/** Edits each write-behind cache has acknowledged and not yet written. */
	unwritten?: Record<string, BufferedWrite[]>;
	/** Acknowledged edits lost with a cache before they reached the database. */
	lostWrites?: number;
	wires: Record<string, RequestLink>;
	storage?: StorageState;
	/** Plain data, so a save can hold a second under way. */
	second?: NetworkProgress;
	forwardedByNode?: Record<string, number>;
	lastTrace?: Trace;
	lastFailedRead?: Trace;
	lastStaleRead?: Trace;
}
export const emptyNetwork = (): NetworkMemory => ({ caches: {}, pools: {}, poolLimits: {}, wires: {} });
/** What a network plans and reports on: the engine that hosts it. */
export interface NetworkHost {
	schedule(at: number, event: NetworkEvent): void;
	readonly traffic?: Traffic;
}
/** What holds on the network for one second: the floor, the routes, the fault in force and each app's web workers. */
export interface NetworkSetup {
	board: Board;
	time: number;
	incident: WorldIncident | null;
	webSlots: ReadonlyMap<string, number>;
	routes?: Connections;
	/** False while the public service is switched off: replies that arrive are not counted as served. */
	online?: boolean;
	responseTiming?: TimingHistogram;
	faultWindow?: { start: number; end: number; replies: number; lateReplies?: number };
}
const tally = () => ({ reads: 0, shop: 0, fresh: 0, previousReads: 0, previousShop: 0, stale: 0, failed: 0, failedShop: 0 });
export type NetworkTally = { reads: number; shop: number; fresh: number; previousReads: number; previousShop: number; stale: number; failed: number; failedShop: number };
/**
 * The web requests of a floor whose machines are granted work by the second. It runs on the engine that hosts
 * it: `open` reads the floor as a second begins, requests move as events of that engine, and `close` returns
 * what the second delivered. A request past a machine's grant for the second is turned away at once.
 * `resume` reads the floor again inside a second, after an edit or a restored save.
 */
export class ServiceNetwork {
	/** A public read was answered: called with the time of the reply and the request's id, before it is counted. */
	onRead?: (at: number, id: number) => void;
	/** A public read failed at `at`. */
	onFailedRead?: (at: number, id: number) => void;
	links!: RequestLinks;
	private budgets: Record<string, WorkerBudget> = {};
	private forwardedByNode: Record<string, number> = {};
	private client: Machine | undefined;
	private web!: Stations;
	private readonly cacheItems = new Map<string, CacheItems>();
	private readonly meters = new Map<string, CacheMeter>();
	private readonly buffers = new Map<string, WriteBuffer>();
	private records!: Records;
	private board!: Board;
	private time = 0;
	private incident: WorldIncident | null = null;
	private routes!: Connections;
	private responseTiming?: TimingHistogram;
	private faultWindow?: NetworkSetup['faultWindow'];
	private online = true;
	private delivered = tally();
	/** Requests each machine turned away in the second under way. */
	blocked: Record<string, number> = {};

	constructor(private readonly memory: NetworkMemory, private readonly host: NetworkHost) {}

	/** What the second under way has delivered so far. */
	get tally(): Readonly<NetworkTally> { return this.delivered; }

	/** Second `setup.time` begins. */
	open(setup: NetworkSetup) {
		const { board, time, incident } = setup, memory = this.memory;
		const progress: NetworkProgress = memory.second = { budgets: {}, delivered: tally(), blocked: {} };
		// Grants are handed out once the floor is awake: work a machine does on waking is not counted against one.
		this.budgets = progress.budgets;
		this.cacheItems.clear();
		this.meters.clear();
		this.buffers.clear();
		this.connect(setup, progress, false);
		this.advanceReplication(time * 1000);
		// A cache that is down restarts empty: its copies and any unwritten edits are gone.
		for (const n of board.nodes) if (incident?.target === n.id && incident.kind === 'device-down') this.web.powerLost(n, time * 1000);
		for (const id in memory.unwritten ?? {}) if (!board.nodes.some(n => n.id === id)) {
			memory.lostWrites = (memory.lostWrites ?? 0) + memory.unwritten![id].length;
			delete memory.unwritten![id];
		}
		this.web.wake(time * 1000);
		for (const n of board.nodes) {
			if (n.kind !== 'cache') continue;
			const entries = memory.caches[n.id];
			const limit = (n.cachePolicy ?? defaultCachePolicy).entries;
			if (entries && entries.length > limit) entries.splice(0, entries.length - limit);
		}
		this.grant(setup, progress);
	}
	/**
	 * The floor changed inside second `setup.time`, or a save taken inside it was restored: the routes, cables
	 * and grants are read again and the second goes on with what it had spent and delivered.
	 */
	resume(setup: NetworkSetup) {
		const progress = this.memory.second ??= { budgets: {}, delivered: tally(), blocked: {} };
		this.connect(setup, progress, true);
		this.grant(setup, progress);
	}
	/**
	 * Each machine's grant for the second. A machine whose grant changed keeps what it has already spent, so a
	 * grant that shrank below that leaves less than nothing: the work stays spent if the grant grows back.
	 */
	private grant({ board, time, incident, webSlots }: NetworkSetup, progress: NetworkProgress) {
		const granted: NetworkProgress['budgets'] = {};
		for (const n of board.nodes) {
			const pool = this.pool(n);
			if (pool && !progress.budgets[n.id]) pool.beginWindow(time * 1000);
			let cap = serviceCapacity(n);
			if (n.kind === 'app')
				cap = Math.min(cap, (webSlots.get(n.id) ?? 0) * machines.app.capacity);
			if (incident?.target === n.id) {
				if (incident.kind === 'storage-restart')
					cap = storageRecovery(time - incident.start).index ? cap : 0;
				else if (incident.kind === 'disk-pressure') cap /= diskPressureSlowdown;
				else if (incident.kind === 'app-outage' || incident.kind === 'device-down') cap = 0;
			}
			cap = Math.floor(cap);
			const before = progress.budgets[n.id];
			granted[n.id] = { cap, remaining: before ? cap - (before.cap - before.remaining) : cap };
		}
		this.budgets = progress.budgets = granted;
	}
	private connect(setup: NetworkSetup, progress: NetworkProgress, resume: boolean) {
		const { board, time, incident } = setup, memory = this.memory, traffic = this.host.traffic;
		const routes = setup.routes ?? new Connections(board, incident);
		this.board = board;
		this.time = time;
		this.incident = incident;
		this.routes = routes;
		this.online = setup.online ?? true;
		this.responseTiming = setup.responseTiming;
		this.faultWindow = setup.faultWindow;
		this.blocked = progress.blocked;
		this.delivered = progress.delivered;
		this.client = board.nodes.find((n) => n.kind === 'client');
		this.forwardedByNode = memory.forwardedByNode ??= {};
		this.records = new Records(memory.storage ??= newStorage());
		this.links = new RequestLinks(board, memory.wires, (time + 1) * 1000, resume);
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
			schedule: (at, e) => this.host.schedule(at, e),
			finish: (trace, at, ok) => this.finish(trace, at, ok),
			lookup: (trace, hit) => { trace.steps.at(-1)!.operation = hit ? 'Cache hit' : 'Cache miss'; },
			writeBuffer: id => this.writeBuffer(id),
			lost: (_, writes) => { memory.lostWrites = (memory.lostWrites ?? 0) + writes.length; },
		}, webStation);
	}
	/** A request enters at the public handoff `offset` ms into the open second. */
	admit(key: number, sequence: number, op: Trace['kind'], offset: number, catalog = false) {
		const start = this.time * 1000 + offset;
		const trace: Trace = { catalog, id:sequence, kind:op, key, start, steps:[], version:0, expected:1, ok:false, ms:0, path:[] };
		this.host.schedule(start, {kind:'offer', trace, node:this.client?.id ?? ''});
	}
	/** The open second ends: what the caches and write buffers hold is put away, and its tally returns. */
	close() {
		this.flush();
		return this.delivered;
	}
	/** Writes what the caches and write buffers hold into the network's plain data, where a save finds it. */
	flush() {
		for (const [id, items] of this.cacheItems) {
			const entries = this.memory.caches[id] ??= [];
			entries.length = 0;
			for (const [key, item] of items) entries.push({ key: Number(key.slice(key.lastIndexOf('/') + 1)),
				version: item.record.version, dataset: item.dataset, expires: item.expires / 1000, expiresMs: item.expires });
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
	private cache(id: string): CacheItems {
		let items = this.cacheItems.get(id);
		if (items) return items;
		items = new Map();
		for (const entry of this.memory.caches[id] ?? []) items.set((entry.dataset ?? '') + '/' + entry.key,
			{ record: { version: entry.version }, dataset: entry.dataset ?? '', expires: entry.expiresMs ?? entry.expires * 1000 });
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
				this.onFailedRead?.(at, t.id);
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
			this.host.schedule(at, { kind: 'offer', trace: author, node: this.client?.id ?? '' });
		} else if (t.kind === 'author') {
			if (t.dataset === t.expectedDataset && t.version >= t.expected) this.delivered.fresh++;
		} else {
			if (this.responseTiming) recordTiming(this.responseTiming, t.ms);
			if (t.stale) {
				this.delivered.stale++;
				this.memory.lastStaleRead = t;
			}
			this.onRead?.(at, t.id);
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
		const slot = reserveService({ workers: this.budgets[node.id], pool: this.pool(node) },
			at, serviceCapacity(node), trace.start + 1000);
		if (typeof slot === 'string')
			return this.rejectCapacity(trace, node, at, node.label + (slot === 'pool' ? ' connection wait exceeded 150 ms.' : ' has no available capacity.'));
		trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(slot.start - at), operation: hop.reason });
		this.host.schedule(slot.end, { kind: 'processed', trace, hop });
	}
	/** A database's connection pool, at the size its player set or its level gives. Other machines have none. */
	private pool(n: Machine) {
		if (n.kind !== 'primary' && n.kind !== 'replica') return undefined;
		const size = this.memory.poolLimits[n.id] || defaultLimit(n.level);
		const pool = ConnectionPool.over(this.memory.pools[n.id] ??= ConnectionPool.fresh(size, defaultPoolWaitMs));
		if (pool.size !== size) pool.resize(size);
		return pool;
	}
	private rejectCapacity(t: Trace, n: Machine, at: number, reason: string) {
		this.blocked[n.id] = (this.blocked[n.id] ?? 0) + 1;
		t.failure = reason;
		this.finish(t, at, false);
	}
	/** An event this network scheduled comes due. */
	handle(at: number, event: NetworkEvent) {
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
	private advanceReplication(at: number) {
		const incident = this.incident;
		const offlineSource = incident?.kind === 'device-down' ? incident.target : incident?.kind === 'storage-restart' &&
			!storageRecovery(this.time - incident.start).index ? incident.target : undefined;
		this.records.advance(at, this.board, incident?.wireId, offlineSource, this.sendReplication);
	}
	private sendReplication = (source: string, target: string, at: number) => {
		const end = this.links.send(source, target, at, at + 5000);
		const traffic = this.host.traffic;
		if (end !== null) traffic?.leg(traffic.background(), source, target, at, end);
		return end;
	};
}

/**
 * A network that is a whole model of its own, played one second at a time: the Incident Lab's serving sites and
 * the tests of a single floor.
 */
export class NetworkTrial {
	readonly network: ServiceNetwork;
	private readonly engine: Engine<NetworkEvent>;
	private plan?: { setup: NetworkSetup; admit?: (network: ServiceNetwork) => void };
	private last = tally();

	constructor(readonly memory: NetworkMemory = emptyNetwork(), seed = 0) {
		this.engine = new Engine<NetworkEvent>({
			open: index => {
				const plan = this.plan;
				if (plan?.setup.time !== index) return undefined;
				this.network.open(plan.setup);
				plan.admit?.(this.network);
				return undefined;
			},
			close: index => { if (this.plan?.setup.time === index) this.last = this.network.close(); },
			handle: (at, event) => this.network.handle(at, event),
		}, seed);
		this.network = new ServiceNetwork(memory, { schedule: (at, event) => this.engine.schedule(at, event), traffic: this.engine.traffic });
	}
	get traffic() { return this.engine.traffic; }
	/** Plays second `setup.time`. `admit` offers its requests as it opens. Returns what the second delivered. */
	second(setup: NetworkSetup, admit?: (network: ServiceNetwork) => void) {
		if (setup.time * 1000 < this.engine.now) throw new RangeError('Second ' + setup.time + ' has passed');
		this.plan = { setup, admit };
		this.engine.advanceTo((setup.time + 1) * 1000);
		return this.last;
	}
}
