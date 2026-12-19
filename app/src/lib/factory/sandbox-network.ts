import type { Incident } from './incidents';
import { queuedTasks } from './machine-service';
import type { Traffic } from '../game/traffic';
import { Engine } from '../game/engine/engine';
import { Faults, type SiteOutage } from '../game/engine/faults';
import { defaultCachePolicy } from './cache-policy';
import { storageRecovery } from './components/storage-recovery';
import { DatabaseWindow } from './database-window';
import type { WebEvent, Hop, BufferedWrite } from './request-path';
import type { CacheItems, CacheMeter, Capacity, ServiceState, WriteBuffer } from '../game/engine/kernel';
import { Stations } from '../game/engine/stations';
import { webStation } from './web-application';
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
/** The second under way on a network: what has been delivered, and what each machine has turned away. */
export interface NetworkProgress {
	delivered: NetworkTally;
	blocked: Record<string, number>;
}
/** How long a request waits at one busy machine before that machine turns it away. */
export const maxQueueWaitMs = 250;
/**
 * No machine starts work on a request later than this after it was sent. It leaves room for three busy machines
 * in a row, and for the work and the reply to finish inside the deadline: a machine that took requests any later
 * would spend its time on answers nobody is waiting for.
 */
export const lastStartMs = 750;
/** A request not answered this long after it was sent has failed. */
export const requestDeadlineMs = 1000;
export interface NetworkMemory {
	caches: Record<string, RecordCopy[]>;
	/** Each machine's processor: when each of its cores is next free, and what it turned away. */
	machines: Record<string, ServiceState>;
	/** Each database's connections, shared by everything that queries it. */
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
export const emptyNetwork = (): NetworkMemory => ({ caches: {}, machines: {}, pools: {}, poolLimits: {}, wires: {} });
/** What a network plans and reports on: the engine that hosts it. */
export interface NetworkHost {
	schedule(at: number, event: NetworkEvent): void;
	readonly traffic?: Traffic;
	readonly linkLoss?: import('../game/engine/link-loss').LinkLosses;
}
/** What holds on the network for one second: the floor, the routes, the fault in force and each app's web workers. */
export interface NetworkSetup {
	board: Board;
	time: number;
	incident: WorldIncident | null;
	/** How many of each application server's worker slots serve web requests. */
	webSlots: ReadonlyMap<string, number>;
	routes?: Connections;
	/** False while the public service is switched off: replies that arrive are not counted as served. */
	online?: boolean;
	responseTiming?: TimingHistogram;
	faultWindow?: { start: number; end: number; replies: number; lateReplies?: number };
}
const tally = () => ({ reads: 0, shop: 0, fresh: 0, previousReads: 0, previousShop: 0, stale: 0, failed: 0, failedShop: 0 });
export type NetworkTally = { reads: number; shop: number; fresh: number; previousReads: number; previousShop: number; stale: number; failed: number; failedShop: number };
/** The incident as the shared faults read it: the two kinds that take a machine's power or slow its disk. */
function hazard(incident: WorldIncident | null): Incident | null {
	return incident && (incident.kind === 'app-outage' || incident.kind === 'disk-pressure') ? { ...incident, kind: incident.kind } : null;
}
/** The seconds a machine is wholly out of service under `incident`: a device that is down, or storage rebuilding its index. */
function outages(incident: WorldIncident | null): readonly SiteOutage[] {
	if (incident?.kind !== 'device-down' && incident?.kind !== 'storage-restart') return [];
	let end = incident.end;
	// Restarting storage answers again from the second its index is back.
	if (incident.kind === 'storage-restart') {
		end = incident.start;
		while (end < incident.end && !storageRecovery(end - incident.start).index) end++;
	}
	return [{ site: incident.target, machines: new Set([incident.target]), start: incident.start * 1000, end: end * 1000 }];
}

/**
 * The web requests of a floor that tallies what it served second by second. It runs on the engine that hosts
 * it: `open` reads the floor as a second begins, requests move as events of that engine, and `close` returns
 * what the second delivered. Each machine admits a request through its station, as on every web floor: the
 * request waits its turn on the machine's processor and is turned away when the wait would be too long.
 * `resume` reads the floor again inside a second, after an edit or a restored save.
 */
export class ServiceNetwork {
	/** A public read was answered: called with the time of the reply and the request's id, before it is counted. */
	onRead?: (at: number, id: number) => void;
	/** A public read failed at `at`. */
	onFailedRead?: (at: number, id: number) => void;
	links!: RequestLinks;
	private webSlots: ReadonlyMap<string, number> = new Map();
	private faults = new Faults(() => null);
	/** Recent queries per database, for readings. They hold no outcome, so a save does not keep them. */
	private readonly windows = new Map<string, DatabaseWindow>();
	/** What the stations reserve service on. This floor's databases each lend from one pool of their own. */
	private readonly capacity: Capacity;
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

	constructor(private readonly memory: NetworkMemory, private readonly host: NetworkHost) {
		const faults = () => this.faults;
		this.capacity = {
			get faults() { return faults(); },
			machine: id => this.memory.machines[id] ??= { free: 0 },
			second: () => this.time,
			patience: (trace, at) => Math.min(at + maxQueueWaitMs, trace.start + lastStartMs),
			rate: node => this.rate(node),
			pool: (_caller, db) => this.pool(db),
			activeConnections: (db, at) => this.pool(db).inUse(at),
			opened: db => this.pool(db).opened,
			// The pool counts its own connections as it opens them.
			open: () => {},
			window: db => {
				let window = this.windows.get(db);
				if (!window) this.windows.set(db, window = new DatabaseWindow());
				return window;
			},
			refused: () => {},
			pooled: () => {},
		};
	}

	/** What the second under way has delivered so far. */
	get tally(): Readonly<NetworkTally> { return this.delivered; }

	/** Second `setup.time` begins. */
	open(setup: NetworkSetup) {
		const { board, time, incident } = setup, memory = this.memory;
		const progress: NetworkProgress = memory.second = { delivered: tally(), blocked: {} };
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
		// The databases' pools meter one second at a time.
		for (const n of board.nodes) if (n.kind === 'primary' || n.kind === 'replica') this.pool(n.id).beginWindow(time * 1000);
	}
	/**
	 * The floor changed inside second `setup.time`, or a save taken inside it was restored: the routes, cables
	 * and worker slots are read again and the second goes on with what it had queued and delivered.
	 */
	resume(setup: NetworkSetup) {
		const progress = this.memory.second ??= { delivered: tally(), blocked: {} };
		this.connect(setup, progress, true);
	}
	/**
	 * Requests per second `n` serves. An application server gives its web requests only the worker slots the
	 * floor has not put to clicks or renders.
	 */
	private rate(n: Machine) {
		const whole = serviceCapacity(n);
		return n.kind === 'app' ? Math.min(whole, (this.webSlots.get(n.id) ?? 0) * machines.app.capacity) : whole;
	}
	/** Requests waiting for `n`'s processor at `at`. */
	queued(n: Machine, at: number) {
		return queuedTasks(this.memory.machines[n.id], this.rate(n), at);
	}
	private connect(setup: NetworkSetup, progress: NetworkProgress, resume: boolean) {
		const { board, time, incident } = setup, memory = this.memory, traffic = this.host.traffic;
		const routes = setup.routes ?? new Connections(board, incident);
		this.board = board;
		this.time = time;
		this.incident = incident;
		this.webSlots = setup.webSlots;
		const scheduled = hazard(incident), down = outages(incident);
		this.faults = new Faults(() => scheduled, undefined, () => down);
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
			linkLoss: this.host.linkLoss,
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
			online: (id, at) => !this.faults.down(id, at),
			deadline: trace => trace.start + requestDeadlineMs,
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
	/** A request arrives at `node`: its station grants service or turns it away, and the request waits its turn there. */
	private process(trace: Trace, node: Machine, at: number, hop: Hop) {
		if (this.web.arrive(trace, node, at, hop, this.capacity) || !trace.failure || this.faults.down(node.id, at)) return;
		this.blocked[node.id] = (this.blocked[node.id] ?? 0) + 1;
	}
	/**
	 * Database `id`'s connections, at the limit its player set or its level gives. Every caller borrows from this
	 * one pool, so the limit is the database's own.
	 */
	private pool(id: string) {
		const size = this.memory.poolLimits[id] || defaultLimit(this.routes.machine(id)?.level ?? 1);
		const pool = ConnectionPool.over(this.memory.pools[id] ??= ConnectionPool.fresh(size, defaultPoolWaitMs));
		if (pool.size !== size) pool.resize(size);
		return pool;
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

/** A network that is a whole model of its own, played one second at a time: the tests of a single floor. */
export class NetworkTrial {
	readonly network: ServiceNetwork;
	private readonly engine: Engine<NetworkEvent>;
	private plan?: { setup: NetworkSetup; admit?: (network: ServiceNetwork) => void };
	private last = tally();

	constructor(readonly memory: NetworkMemory = emptyNetwork(), seed = 0,
		linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[]) {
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
		}, seed, { linkLoss });
		this.network = new ServiceNetwork(memory, { schedule: (at, event) => this.engine.schedule(at, event),
			traffic: this.engine.traffic, linkLoss: this.engine.linkLoss });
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
