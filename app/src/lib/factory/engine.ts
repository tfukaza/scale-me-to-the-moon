import { busyLanes, queuedTasks } from './machine-service';
import { abandonWalk } from '../game/stations/modules';
import { DatabaseWindow, type DatabaseActivity } from './database-window';
import type { WebEvent, Hop, BufferedWrite } from './request-path';
import { landFlight, type Capacity, type CacheMeter, type Flight, type MachineState, type WriteBuffer, type WriteReceipt } from '../game/engine/kernel';
import { Faults, type SiteOutage } from '../game/engine/faults';
import { Stations } from '../game/engine/stations';
import { stationsFor, webStation } from './web-application';
import type { Application } from '../game/stations/app';
import { RequestLinks } from './request-links';
import { MediaJobs, type MediaJob } from './media-jobs';
import { ViewCounts } from './view-counts';
import { LockReservations } from '../game/resources/locks';
import { Engine } from '../game/engine/engine';
import { audienceRow, newService, RecentAudience, restoreService, sampleService, serviceHealth, type ServiceRecord } from './service';
import { Records, newStorage } from './records';
import { surgeLength, Surges } from './surges';
import { CustomerMonitor } from './monitor';
import { type RunEvent } from './monitor';
import { inWindow, type Incident } from './incidents';
import { Connections } from './connections';
import type { PublicIngress } from './public-ingress';
import { isPooler, serviceCapacity, hourly, type Board, type Machine, type Offer } from './topology';
import { classArrivals, partialRushes, editOffsets, editDelayMs, rate, type RequestClass, type Trace, type Entry } from './workload';
import { cacheIsLive } from './cache-policy';
import { CacheWindow, type CacheReading } from './cache-window';
import { ConnectionPool, coresPerLevel, defaultMaxConnections, defaultPooler, efficientConnectionsPerLevel, type ConnectionReading } from './connection-pool';
const maxQueueWaitMs = 2000;

type Scheduled = WebEvent
	| { kind: 'start'; op: Trace['kind']; key: number; manual?: boolean; expected?: number; dataset?: string; headline?: string; probeAt?: number; token?: string; audienceAt?: number; cls?: number }
	| { kind: 'ingress'; trace: Trace; id: string };
/** What a second was opened with. Its close needs it, and it travels with the close so a save inside the second is complete. */
interface SecondPlan { count: number; offset: number; event: Incident | null }

interface FactoryWorkload {
	readonly linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[];
	readonly operations?: Application;
	readsPerSecond: () => number;
	hot: number;
	authorEvery?: number;
	/** Requests the level sends at fixed times, in ms from the start, on top of the generated reads. */
	script?: readonly ScriptedRequest[];
	/** Request classes the level sends every second, such as watch pages, video segments and uploads. */
	classes?: readonly RequestClass[];
	/** Whole sites the level takes down in turn, such as a zone drill. */
	outages?: readonly SiteOutage[];
}
interface ScriptedRequest {
	readonly at: number;
	readonly key: number;
	/** A read unless set. */
	readonly op?: 'read' | 'edit';
}

/** The outages of a floor without a drill, shared so reading them allocates nothing. */
const noOutages: readonly SiteOutage[] = [];

export class Factory {
	readonly surges = new Surges();
	measureEvents: readonly RunEvent[] = [];
	get incident() {
		return this.surges.incident;
	}
	impact = { reads: 0, onTime: 0, faults: 0 };
	incidentExample: Trace | null = null;
	/**
	 * The clock, event queue and packet record. A simulated second is one of its intervals: the engine opens it
	 * (arrivals are scheduled and the routes in force are read from the board) and closes it (statistics are sampled).
	 */
	private readonly engine: Engine<Scheduled, SecondPlan, MachineState>;
	get time() { return this.engine.interval; }
	/** The simulated clock in milliseconds. It can stand inside a second while the floor plays slowly. */
	get now() { return this.engine.now; }
	get arrivals() { return this.engine.issued; }
	reads = 0;
	onTime = 0;
	completed = 0;
	stale = 0;
	authorReads = 0;
	failed = 0;
	lastCustomer: Trace | null = null;
	pendingCustomer = false;
	private pendingJourneys = 0;
	readonly practiceReplies: Trace[] = [];
	private records = new Records(newStorage());
	private receipts = new Map<string, WriteReceipt>();
	lastRate = 0;
	lastThroughput = 0;
	private deliveredReads = 0;
	private monitor = new CustomerMonitor();
	workloadReplyObserved?: (trace: Trace) => void;
	workloadStarted?: (trace: Trace) => void;
	workloadPickup?: (job: MediaJob, slot: number, at: number) => void;
	private publicSample = { completed: 0, met: 0, missed: 0, stale: 0, slow: null as Trace | null };
	private latestPromise = { met: 0, completed: 0 };
	private latestStale = 0;
	private audience = { readers: 0, happyReaders: 0, authors: 0, happyAuthors: 0 };
	private readonly recentAudience = new RecentAudience();
	get audienceCounts() {
		return { ...this.audience };
	}
	get audienceRows() {
		const a = this.audience;
		return [audienceRow(this.offer.audience === 'shop' ? 'Shoppers' : 'Readers', a.readers, a.happyReaders),
			audienceRow('Authors', a.authors, a.happyAuthors)];
	}
	get customerProfiles() {
		const shop = this.offer.audience === 'shop';
		return [
			this.recentAudience.snapshot('public', shop ? 'Shoppers' : 'Readers',
				shop ? 'Product page within 200 ms' : 'Page within 200 ms', this.time),
			this.recentAudience.snapshot('author', shop ? 'Merchants' : 'Authors', 'Latest edit within 200 ms', this.time),
		];
	}
	get lastPublicDeadlineRate() {
		const { met, completed } = this.latestPromise;
		return completed ? 100 * met / completed : null;
	}
	monitorSnapshot() {
		const phase = this.service.phase;
		const { met, completed } = this.latestPromise;
		return this.monitor.snapshot([
			{ id: 'promise', label: (this.offer.requireFreshReads ? 'Fresh public reads within 200 ms' : 'Public reads within 200 ms') + ' · last second',
				value: completed ? met + ' / ' + completed : '—' },
			{ id: 'affected', label: 'Affected public reads · last second', value: completed - met },
			{ id: 'health', label: 'Service health', value: serviceHealth(this.service, this.lastThroughput) },
			{ id: 'requests', label: 'Incoming', value: phase === 'preparing' ? '—' : this.lastRate + ' req/s' },
			{ id: 'throughput', label: 'Public replies', value: this.lastThroughput + '/s' },
			{ id: 'latency', label: 'Successful read response p95', value: this.p95 === null ? '—' : this.p95 + ' ms' },
			{ id: 'stale', label: 'Stale replies', value: this.latestStale },
			{ id: 'lease', label: 'Lease', value: '$' + hourly(this.board) + '/hr' },
		], this.time);
	}
	p95: number | null = null;
	served = 100;
	events: Entry[] = [];
	traces: Trace[] = [];
	worst: Trace | null = null;
	lastAuthor: Trace | null = null;
	lastCacheHit: Trace | null = null;
	coldRead: Trace | null = null;
	repeatedRead: Trace | null = null;
	lastStaleRead: Trace | null = null;
	lastExpiredRead: Trace | null = null;
	lastDeadlineRead: Trace | null = null;
	lastSurgeStaleRead: Trace | null = null;
	history: { rate: number; latency: number | null; success: number; cost: number }[] = [];
	/** Every request, reply and background message as it crosses cables and waits at machines. */
	get traffic() { return this.engine.traffic; }
	/** Messages sent on each cable in the last simulated second. */
	get flow() { return this.traffic.flow; }
	/** Replies carried on each cable in the last simulated second. */
	get replyFlow() { return this.traffic.replyFlow; }
	/** Whether the seconds that open during the current advance carry public traffic. */
	private openTraffic: 'live' | 'manual' = 'live';
	private get states() { return this.engine.states; }
	private cacheCounters = new Map<string, CacheMeter>();
	/** Edits each write-behind cache has acknowledged but not yet written to its database. */
	private writeBuffers = new Map<string, WriteBuffer>();
	/** Recent reader lookups per cache, for the floor's hit-ratio bar. */
	private cacheWindows = new Map<string, CacheWindow>();
	/** Connection pools keyed `caller>database`: each app's own pool, or a PgBouncer's server pool. */
	private pools = new Map<string, ConnectionPool>();
	/** Backend connections each database holds open, summed over every pool that reaches it. */
	private dbConnections = new Map<string, number>();
	/** Recent queries per database, for its inspector readings and the surge's peak figures. */
	private dbWindows = new Map<string, DatabaseWindow>();
	/** Each database's reading at the busiest second of the surge, so the evidence outlives the run. */
	private dbPeaks = new Map<string, ConnectionReading>();

	/** The outage and slowdown in force: the surge's incident, and any public fiber that is down. */
	private readonly faults = new Faults(() => this.incident, undefined,
		() => this.workload?.outages ?? noOutages);
	/** What stations reserve service on. Surge counters are fed from here, so stations never see the surge. */
	private readonly capacity: Capacity = {
		faults: this.faults,
		machine: id => this.state(id),
		second: () => this.time,
		patience: trace => trace.start + maxQueueWaitMs,
		pool: (caller, db, shape) => this.connectionPool(caller + '>' + db, shape),
		activeConnections: (db, at) => this.activeConnections(db, at),
		opened: db => this.dbConnections.get(db) ?? 0,
		open: db => { this.dbConnections.set(db, (this.dbConnections.get(db) ?? 0) + 1); },
		window: db => this.databaseWindow(db),
		refused: (trace, reason) => {
			if (!trace.manual && this.surges.peak(trace.start / 1000)) this.surges.counts[reason]++;
		},
		pooled: (trace, db) => {
			if (trace.manual || !this.surges.peak(trace.start / 1000)) return;
			this.surges.counts.peakDbConnections = Math.max(this.surges.counts.peakDbConnections, this.dbConnections.get(db) ?? 0);
		},
	};

	/** Running totals of the second under way. They reset when it closes. */
	private readonly samples: number[] = [];
	private recentFailed = 0;
	private recentDone = 0;
	constructor(
		public board: Board,
		public offer: Offer,
		private readonly forecastSeed = 7143,
		public service: ServiceRecord = newService('online'),
		private readonly workload?: FactoryWorkload,
		private readonly ingress?: PublicIngress,
	) {
		this.engine = new Engine<Scheduled, SecondPlan, MachineState>({
			open: () => this.openSecond(this.openTraffic),
			close: (sec, plan) => this.closeSecond(sec, plan),
			handle: (at, event) => this.dispatch(at, event),
		}, forecastSeed, { linkLoss: workload?.linkLoss });
		this.records = new Records(newStorage(), board.copies);
		this.note('SYSTEM', service.phase === 'preparing' ? 'Factory ready for construction.' : 'Factory online.');
	}
	/** Everything a fresh Factory on the same board needs to continue this run, at any moment of the clock. */
	checkpoint() {
		const clock = this.engine.checkpoint();
		return structuredClone({
			time: this.time,
			now: clock.now,
			second: { samples: this.samples, recentFailed: this.recentFailed, recentDone: this.recentDone,
				deliveredReads: this.deliveredReads, publicSample: this.publicSample },
			windows: { database: [...this.dbWindows].map(([id, window]) => [id, window.save()] as const),
				cache: [...this.cacheWindows].map(([id, window]) => [id, window.save()] as const) },
			service: { ...this.service },
			audience: { ...this.audience },
			recentAudience: this.recentAudience.save(),
			rng: clock.random,
			streams: clock.streams,
			arrivals: this.arrivals,
			ingress: this.ingress?.checkpoint(),
			storage: this.records.state,
			receipts: [...this.receipts],
			states: [...this.states].map(([id, s]) => ({id, ...s, cache: [...s.cache]})),
			scheduled: clock.events,
			cacheCounters: [...this.cacheCounters],
			writeBuffers: [...this.writeBuffers].map(([id, buffer]) => [id, [...buffer]] as const),
			pools: [...this.pools].map(([key, pool]) => [key, pool.save()] as const),
			telemetry: { events: this.events, traces: this.traces, flow: [...this.flow], replyFlow: [...this.replyFlow],
				counting: this.traffic.counting(),
				worst: this.worst, lastAuthor: this.lastAuthor, lastCacheHit: this.lastCacheHit,
				lastSurgeStaleRead: this.lastSurgeStaleRead, incidentExample: this.incidentExample },
			pendingCustomer: this.pendingCustomer,
			pendingJourneys: this.pendingJourneys,
			practiceReplies: this.practiceReplies,
			lastCustomer: this.lastCustomer,
			totals: { reads: this.reads, completed: this.completed, onTime: this.onTime, stale: this.stale,
				authorReads: this.authorReads, failed: this.failed, impact: this.impact },
			history: this.history.slice(),
			successfulResponseHistory: true,
			monitor: this.monitor.save(),
			promiseSample: this.latestPromise,
			staleSample: this.latestStale,
			throughputSample: this.lastThroughput,
			lastStaleRead: this.lastStaleRead,
			lastExpiredRead: this.lastExpiredRead,
			lastDeadlineRead: this.lastDeadlineRead,
			surges: this.surges.checkpoint(),
			forks: [...this.forks],
			flights: [...this.flights],
			jobs: this.jobs.save(),
			views: this.views.save(),
			locks: this.locks.save(clock.now),
		});
	}
	restore(data: ReturnType<Factory['checkpoint']> & { versions?: [number,number][]; headlines?: [number,string][] }) {
		if (
			!Number.isSafeInteger(data?.time) ||
			data.time < 0 ||
			(data.now !== undefined && (!Number.isFinite(data.now) || Math.floor(data.now / 1000) !== data.time)) ||
			!Number.isSafeInteger(data.arrivals) ||
			!Number.isSafeInteger(data.rng) ||
			!data.surges?.counts ||
			(data.surges.start !== null && !Number.isSafeInteger(data.surges.start)) ||
			(data.surges.last && !Array.isArray(data.surges.last.missed))
		)
			return;
		try {
			data = structuredClone(data);
			this.engine.restore({
				now: data.now ?? data.time * 1000, nextId: data.arrivals + 1, random: data.rng, streams: data.streams,
				events: data.scheduled ?? [],
			}, new Map((data.states ?? []).map(s => [s.id, { ...s, cache: new Map(s.cache) }])));
		} catch {
			return;
		}
		this.traffic.clear();
		this.samples.length = 0;
		this.samples.push(...(data.second?.samples ?? []));
		this.recentFailed = data.second?.recentFailed ?? 0;
		this.recentDone = data.second?.recentDone ?? 0;
		this.deliveredReads = data.second?.deliveredReads ?? 0;
		this.publicSample = data.second?.publicSample ?? { completed: 0, met: 0, missed: 0, stale: 0, slow: null };
		this.dbWindows = new Map((data.windows?.database ?? []).map(([id, saved]) => [id, DatabaseWindow.restore(saved)]));
		this.cacheWindows = new Map((data.windows?.cache ?? []).map(([id, saved]) => [id, CacheWindow.restore(saved)]));
		this.service = restoreService(data.service, data.time > 0);
		if (data.audience && Object.values(data.audience).every(n => Number.isSafeInteger(n) && n >= 0))
			this.audience = { ...data.audience };
		this.recentAudience.restore(data.recentAudience);
		if (data.ingress) this.ingress?.restore(data.ingress);
		this.records = new Records(data.storage ?? newStorage(), this.board.copies);
		if (!data.storage && Array.isArray(data.versions)) {
			const root = this.board.nodes.find(n => n.kind === 'primary');
			const titles = new Map(data.headlines);
			if (root) for (const [key, version] of data.versions)
				this.records.seed(root.id, key, { version, headline: key === 0 ? titles.get(version) : undefined });
		}
		this.receipts = new Map(data.receipts);
		this.cacheCounters = new Map(data.cacheCounters);
		this.writeBuffers = new Map((data.writeBuffers ?? []).map(([id, entries]) => [id, new Map(entries)]));
		this.pools = new Map((data.pools ?? []).map(([key, saved]) => [key, ConnectionPool.restore(saved)]));
		this.countConnections();
		if (data.telemetry) {
			const history = data.telemetry;
			this.events = history.events.slice(0, 80);
			this.traces = history.traces.slice(0, 40);
			this.traffic.restoreMeters(history.flow, history.replyFlow, history.counting);
			this.worst = history.worst;
			this.lastAuthor = history.lastAuthor;
			this.lastCacheHit = history.lastCacheHit;
			this.lastSurgeStaleRead = history.lastSurgeStaleRead;
			this.incidentExample = history.incidentExample;
		}
		this.pendingCustomer = !!data.pendingCustomer;
		this.pendingJourneys = data.pendingJourneys ?? Number(this.pendingCustomer);
		this.practiceReplies.length = 0;
		if (data.practiceReplies) this.practiceReplies.push(...data.practiceReplies.slice(-5));
		this.lastCustomer = data.lastCustomer ?? null;
		if (data.totals) {
			for (const key of ['reads','completed','onTime','stale','authorReads','failed'] as const)
				if (Number.isSafeInteger(data.totals[key])) this[key] = data.totals[key];
			if (data.totals.impact) this.impact = { ...data.totals.impact };
		}
		this.surges.restore(data.surges);
		this.forks = new Map(data.forks ?? []);
		this.flights = new Map(data.flights ?? []);
		this.jobs.restore(data.jobs);
		this.views.restore(data.views);
		this.locks.restore(data.locks);
		this.history = Array.isArray(data.history) ? data.history.slice(-60) : [];
		if (!data.successfulResponseHistory)
			this.history = this.history.map(sample => ({ ...sample, latency: null }));
		this.monitor = new CustomerMonitor(data.monitor);
		this.latestPromise = data.promiseSample ?? { met: 0, completed: 0 };
		this.latestStale = data.staleSample ?? 0;
		this.lastThroughput = data.throughputSample ?? 0;
		this.lastStaleRead = data.lastStaleRead ?? null;
		this.lastExpiredRead = data.lastExpiredRead ?? null;
		this.lastDeadlineRead = data.lastDeadlineRead ?? null;
		const latest = this.history.at(-1);
		if (latest) {
			this.lastRate = latest.rate;
			this.p95 = latest.latency;
			this.served = latest.success;
		}
		// A save taken inside a second resumes on that second's routes, which only its opening builds.
		if (this.engine.opened) {
			this.route();
			this.connect(this.time, true);
		}
	}
	note(tag: string, text: string, trace?: Trace) {
		if (tag === 'BUILD' && this.offer.outageRecord) this.surges.recordRelayChange(this.time, text);
		this.events.unshift({ time: this.time, tag, text, trace });
		this.events.length = Math.min(this.events.length, 80);
	}

	private state(id: string) {
		let s = this.states.get(id);
		if (!s) {
			s = { free: 0, processed: 0, forwarded: 0, arrivals: 0, incoming: 0, cache: new Map() };
			this.states.set(id, s);
		}
		return s;
	}
	/** The share of the machine's cores at work right now: 0 when idle, 1 when every core is busy. */
	utilization(id: string) {
		const p = this.states.get(id), now = this.engine.now;
		// A job worker is as busy as its slots are full.
		if (this.graph?.machine(id)?.kind === 'encoder') return this.jobs.load(id, now);
		if (!p) return 0;
		return p.lanes?.length ? busyLanes(p, now) / p.lanes.length : p.free > now ? 1 : 0;
	}
	queue(n: Machine) {
		return queuedTasks(this.states.get(n.id), serviceCapacity(n), this.engine.now);
	}
	promote(n: Machine) { return this.records.promote(n); }
	inspectRouting(n: Machine) {
		const graph = new Connections(this.board, null, id => this.offline(id));
		return graph.inspect(n, n.kind === 'replica' ? this.records.read(n, 0)?.version : undefined);
	}
	machineSnapshot(n: Machine) {
		return {
			incoming: this.states.get(n.id)?.incoming ?? 0,
			capacity: serviceCapacity(n),
			waiting: this.queue(n),
		};
	}
	queueFeedback(n: Machine) {
		if (n.kind !== 'primary') return undefined;
		const current = this.states.get(n.id);
		return {
			waiting: this.queue(n),
			rejected: current?.rejections?.second === this.time - 1 ? current.rejections.count : 0,
		};
	}
	private cacheMeter(id: string) {
		let meter = this.cacheCounters.get(id);
		if (!meter) {
			meter = { hits: 0, misses: 0, expired: 0, evicted: 0 };
			this.cacheCounters.set(id, meter);
		}
		return meter;
	}
	/** Reader hits and misses at a cache over the last few seconds, or undefined before its first lookup. */
	cacheReading(id: string): CacheReading | undefined {
		return this.cacheWindows.get(id)?.read(this.time);
	}
	/** The record keys a cache holds copies of, in the order it would evict them: the first goes next. */
	cacheKeys(id: string) {
		const keys: number[] = [];
		for (const [stored, item] of this.states.get(id)?.cache ?? [])
			if (cacheIsLive(item.expires, this.engine.now)) keys.push(Number(stored.slice(stored.lastIndexOf('/') + 1)));
		return keys;
	}
	cacheSnapshot(id: string) {
		const cache = this.states.get(id)?.cache;
		let resident = 0;
		let lastExpiry = 0;
		for (const item of cache?.values() ?? []) {
			if (!cacheIsLive(item.expires, this.engine.now)) continue;
			resident++;
			lastExpiry = Math.max(lastExpiry, item.expires);
		}
		const meter = this.cacheCounters.get(id);
		const buffer = this.writeBuffers.get(id);
		let oldestUnwritten: number | null = null;
		for (const write of buffer?.values() ?? []) oldestUnwritten = Math.min(oldestUnwritten ?? write.since, write.since);
		return { hits: meter?.hits ?? 0, misses: meter?.misses ?? 0, expired: meter?.expired ?? 0,
			evicted: meter?.evicted ?? 0, invalidated: meter?.invalidated ?? 0, resident, lastExpiry,
			unwritten: buffer?.size ?? 0, oldestUnwritten };
	}
	private writeBuffer(id: string) {
		let buffer = this.writeBuffers.get(id);
		if (!buffer) this.writeBuffers.set(id, buffer = new Map());
		return buffer;
	}
	/** Acknowledged edits that will never reach the database. A loss during a scored surge fails it. */
	private loseWrites(cache: string, writes: readonly BufferedWrite[]) {
		if (!writes.length) return;
		for (const write of writes) if (this.surges.peak(write.since / 1000)) this.surges.counts.lostWrites++;
		const label = this.graph?.machine(cache)?.label ?? this.board.nodes.find(n => n.id === cache)?.label ?? 'A cache';
		this.note('INCIDENT', label + ' lost ' + writes.length + (writes.length === 1 ? ' saved edit' : ' saved edits')
			+ ' it had not written to the database yet.');
	}
	/**
	 * A machine without power keeps nothing it held in memory. A cache that is offline, or was removed, restarts
	 * empty, and the edits it held for write-behind are lost.
	 */
	private dropMemory(at: number) {
		for (const n of this.board.nodes) if (this.offline(n.id)) this.web.powerLost(n, at);
		for (const [id, buffer] of this.writeBuffers) {
			if (this.graph.machine(id)) continue;
			this.loseWrites(id, [...buffer.values()]);
			this.writeBuffers.delete(id);
		}
	}
	private graph!: Connections;
	private get sharedPublication() {
		return !!(this.offer.requireFreshReads || this.offer.sharedPublication);
	}
	/** A database's open connections, pool sizes and the pools' recent pressure, for inspectors and the floor. */
	connectionReading(id: string): ConnectionReading | undefined {
		const n = this.graph?.machine(id);
		if (!n) return undefined;
		if (isPooler(n)) {
			let busy = 0, opened = 0, waited = 0, timeouts = 0, size = 0;
			for (const [key, pool] of this.pools) if (key.startsWith(id + '>')) {
				busy += pool.inUse(this.engine.now); opened += pool.opened; waited += pool.waited; timeouts += pool.timeouts; size += pool.size;
			}
			return { opened, busy, limit: size || (n.connections ?? defaultPooler).pool, waited, timeouts };
		}
		if (n.kind !== 'primary' && n.kind !== 'replica') return undefined;
		let busy = 0, waited = 0, timeouts = 0;
		for (const [key, pool] of this.pools) if (key.endsWith('>' + id)) {
			busy += pool.inUse(this.engine.now); waited += pool.waited; timeouts += pool.timeouts;
		}
		const refused = this.states.get(id)?.refusals;
		return { opened: this.dbConnections.get(id) ?? 0, busy, limit: n.maxConnections ?? defaultMaxConnections, waited, timeouts,
			refused: refused && refused.second >= this.time - 3 ? refused.count : 0,
			database: { cores: coresPerLevel * n.level, efficient: efficientConnectionsPerLevel * n.level,
				activity: this.databaseActivity(n, this.time) } };
	}
	/** Each database's reading at the busiest second of the last surge, keyed by machine id. */
	databasePeaks(): Record<string, ConnectionReading> {
		return Object.fromEntries(this.dbPeaks);
	}
	private databaseActivity(n: Machine, second: number, span = 3): DatabaseActivity {
		return this.dbWindows.get(n.id)?.read(second, coresPerLevel * n.level, span) ?? { asked: 0, answered: 0, coresBusy: 0, speed: 100 };
	}
	private databaseWindow(id: string) {
		let window = this.dbWindows.get(id);
		if (!window) this.dbWindows.set(id, window = new DatabaseWindow());
		return window;
	}
	/** Keeps the peak reading and the surge's worst database figures, from the second that just closed. */
	private recordDatabasePeak(sec: number) {
		if (!this.surges.peak(sec)) return;
		const c = this.surges.counts;
		for (const n of this.board.nodes) {
			if (n.kind !== 'primary' || !this.dbWindows.has(n.id)) continue;
			const second = this.databaseActivity(n, sec, 1);
			c.dbLowestSpeed = Math.min(c.dbLowestSpeed, second.speed);
			c.dbPeakCoresBusy = Math.max(c.dbPeakCoresBusy, second.coresBusy);
			if (second.asked >= c.dbPeakAsked) {
				c.dbPeakAsked = second.asked;
				c.dbPeakAnswered = second.answered;
			}
			// The kept reading is the worst of each figure across the surge, matching the run's metrics.
			const reading = this.connectionReading(n.id);
			if (!reading?.database) continue;
			const kept = this.dbPeaks.get(n.id), worst = kept?.database?.activity;
			const busiest = !worst || second.asked >= worst.asked;
			this.dbPeaks.set(n.id, { ...reading, busy: Math.max(reading.busy, kept?.busy ?? 0), opened: Math.max(reading.opened, kept?.opened ?? 0),
				database: { ...reading.database, peak: true, activity: {
					asked: busiest ? second.asked : worst.asked,
					answered: busiest ? second.answered : worst.answered,
					coresBusy: Math.max(second.coresBusy, worst?.coresBusy ?? 0),
					speed: Math.min(second.speed, worst?.speed ?? 100),
				} } });
		}
	}
	/** The pool keyed `caller>database`, resized to `shape` in case its caller was edited. */
	private connectionPool(key: string, shape: { readonly pool: number; readonly waitMs: number }) {
		let pool = this.pools.get(key);
		if (!pool) this.pools.set(key, pool = new ConnectionPool(shape.pool, shape.waitMs));
		pool.size = shape.pool;
		pool.waitMs = shape.waitMs;
		return pool;
	}
	/** Backends of database `db` running or queued for a query at `at`, across every pool that reaches it. */
	private activeConnections(db: string, at: number) {
		let busy = 0;
		for (const [key, pool] of this.pools) if (key.endsWith('>' + db)) busy += pool.inUse(at);
		return busy;
	}
	private countConnections() {
		this.dbConnections.clear();
		for (const [key, pool] of this.pools) {
			const db = key.slice(key.indexOf('>') + 1);
			this.dbConnections.set(db, (this.dbConnections.get(db) ?? 0) + pool.opened);
		}
	}
	/** Closes pools whose caller no longer reaches the database, so their connections stop counting. */
	private prunePools() {
		let removed = false;
		for (const key of this.pools.keys()) {
			const split = key.indexOf('>');
			const caller = key.slice(0, split), db = key.slice(split + 1);
			if (!this.graph.from(caller).some(m => m.id === db)) { this.pools.delete(key); removed = true; }
		}
		if (removed) this.countConnections();
	}
	/** A request arrives at `n`: its station grants service or turns it away, and the request waits its turn there. */
	private step(t: Trace, n: Machine, at: number, hop: Hop) {
		const s = this.state(n.id);
		s.arrivals++;
		if (this.web.arrive(t, n, at, hop, this.capacity)) s.processed++;
	}
	private fail(t: Trace, at: number, reason: string) {
		t.failure = reason;
		this.finish(t, at, false);
	}
	private dispatch = (at: number, event: Scheduled) => {
		if (event.kind === 'start') {
			this.request(event.op, event.key, at, event.expected, event.manual, event.headline, event.probeAt, event.dataset, event.token, event.audienceAt, event.cls);
			return;
		}
		if (event.kind === 'ingress') {
			const t = event.trace;
			const fiber = this.graph.machine(event.id);
			if (!fiber || this.offline(event.id, at)) return this.fail(t, at, 'Public fiber unavailable.');
			return this.web.enter(t, fiber, at);
		}
		if (event.kind === 'failed') { this.impact.faults++; this.finish(event.trace, at, false); return; }
		this.web.dispatch(at, event);
	};
	/**
	 * Requests a Splitter forked, by the id each arrived with: how many of its trays are still moving, the tray that
	 * answers the customer once one has reached a Reply, and the trays waiting at a Merge for another.
	 */
	private forks = new Map<number, { flying: number; answerer?: number; parked: Record<string, Trace> }>();
	private split(t: Trace): Trace {
		const root = t.root ??= t.id;
		const fork = this.forks.get(root);
		if (fork) fork.flying++;
		else this.forks.set(root, { flying: 2, parked: {} });
		return { ...t, id: this.engine.allocateId(), steps: t.steps.map(s => ({ ...s })), path: t.path && [...t.path],
			replies: t.replies && [...t.replies], from: t.from && [...t.from], walk: undefined };
	}
	private gather(t: Trace, at: number, place: string) {
		const fork = t.root === undefined ? undefined : this.forks.get(t.root);
		if (!fork) return 'alone';
		const waiting = fork.parked[place];
		if (waiting) {
			delete fork.parked[place];
			this.traffic.end(waiting.id, at, false);
			return waiting;
		}
		if (fork.flying > 1) {
			fork.flying--;
			fork.parked[place] = t;
			return 'wait';
		}
		// No other tray is still moving: nothing will come to meet this one.
		const answered = fork.answerer !== undefined;
		this.closeFork(t.root!, at);
		if (answered) this.traffic.end(t.id, at, false);
		else t.root = undefined;
		return answered ? 'spent' : 'dead';
	}
	/** A tray of a forked request reaches a Reply. The first one there answers the customer; a later one ends there. */
	private claim(t: Trace, at: number) {
		const fork = t.root === undefined ? undefined : this.forks.get(t.root);
		if (!fork) return true;
		if (fork.answerer === undefined) {
			fork.answerer = t.id;
			return true;
		}
		if (--fork.flying === 0) this.closeFork(t.root!, at);
		this.traffic.end(t.id, at, false);
		return false;
	}
	/**
	 * One tray of a forked request ends. Returns whether that is the customer's outcome: the end of the tray that
	 * answers, or the last moving tray failing with no answer on its way.
	 */
	private settle(t: Trace, at: number, ok: boolean) {
		const fork = this.forks.get(t.root!);
		if (!fork) return true;
		const outcome = fork.answerer === t.id || (fork.answerer === undefined && fork.flying === 1);
		if (--fork.flying === 0) this.closeFork(t.root!, at);
		if (!outcome) this.traffic.end(t.id, at, !ok);
		return outcome;
	}
	private closeFork(root: number, at: number) {
		const fork = this.forks.get(root);
		if (!fork) return;
		this.forks.delete(root);
		for (const waiting of Object.values(fork.parked)) {
			this.traffic.end(waiting.id, at, fork.answerer === undefined);
			if (waiting.walk) abandonWalk(waiting.walk, at);
		}
	}
	private finish(t: Trace, at: number, ok = true) {
		if (t.root !== undefined && !this.settle(t, at, ok)) return;
		// A fetch that ended without passing back through its cache still lets its waiters look again.
		if (t.flight && this.flights.get(t.flight)?.leader === t.id) landFlight({ flights: this.flights, schedule: (due, event) => this.engine.schedule(due, event), traffic: this.traffic }, t.flight, at);
		// A feed copy its worker could not write is lost work, counted with the jobs the queues gave up on.
		if (t.op === 'store' && !ok && t.kind === 'edit') this.jobs.lose();
		// A batch of views that never reached its store carries them no further.
		if (t.op === 'count' && !ok) this.views.counted(t);
		t.finishedAt = at;
		t.ms = Math.round(at - t.start);
		this.traffic.end(t.id, at, !ok);
		if (this.service.phase === 'offline') {
			ok = false;
			t.failure = t.committed ? 'Reply lost after commit. Outcome unknown to caller.' : 'Service offline.';
		}
		t.ok = ok;
		this.records.observeReply(t);
		const wrongDataset = !!t.expectedDataset && t.dataset !== t.expectedDataset;
		if (t.kind === 'read' && !t.manual && t.ok && t.cacheLookup?.outcome === 'expired') this.lastExpiredRead = t;
		if (!t.manual) this.workloadReplyObserved?.(t);
		if (ok && t.kind === 'read' && !t.manual) {
			if (!this.coldRead && t.cacheLookup?.outcome === 'cold') this.coldRead = t;
			else if (!this.repeatedRead && t.cacheLookup?.outcome === 'hit' && this.coldRead?.key === t.key)
				this.repeatedRead = t;
		}
		if (t.kind === 'read' && t.stale && !t.manual) {
			this.lastStaleRead = t;
			if (this.surges.peak(t.start / 1000)) this.lastSurgeStaleRead = t;
		}
		if (t.ingressId) this.ingress?.complete(t.ingressId, ok);
		if (!t.manual && t.kind === 'read') {
			const fulfilled = ok && t.ms <= 200 && !wrongDataset && (!this.offer.requireFreshReads || !t.stale);
			this.recentAudience.resolve('public', t.start, t, fulfilled);
			const sample = this.publicSample;
			sample.completed++;
			if (t.stale) sample.stale++;
			if (!ok || t.ms > 200 || wrongDataset) {
				sample.missed++;
				if (!sample.slow || t.ms >= sample.slow.ms) sample.slow = t;
			} else if (!this.offer.requireFreshReads || !t.stale) sample.met++;
			this.audience.readers++;
			if (ok) {
				this.samples.push(t.ms);
				this.deliveredReads++;
				if (fulfilled) this.audience.happyReaders++;
			}
		}
		if (!t.manual && (t.kind === 'author' || (t.kind === 'edit' && !ok))) {
			this.audience.authors++;
			const fulfilled = ok && t.version >= t.expected && !wrongDataset && t.ms <= 200;
			if (fulfilled) this.audience.happyAuthors++;
			this.recentAudience.resolve('author', t.audienceAt ?? t.start, t, fulfilled);
		}
		this.completed++;
		if (!this.workload && ok && t.kind === 'read' && !t.manual) {
			if (this.surges.start === null)
				this.surges.schedule(Math.ceil(at / 1000) + 30, this.board, this.offer, this.forecastSeed);
			this.surges.delivered(t.start, t.ms, !!t.stale, wrongDataset);
		}
		if (
			t.kind === 'author' &&
			t.probeAt !== undefined &&
			this.surges.peak(t.probeAt / 1000) &&
			ok &&
			(t.version >= t.expected && (!t.expectedDataset || t.dataset === t.expectedDataset))
		)
			this.surges.counts.fresh++;
		this.recentDone++;
		if (!ok) {
			this.failed++;
			this.recentFailed++;
		}
		if (t.key === 0 && t.ok)
			t.headline = t.headline ?? this.defaultHeadline(t.version);
		if (t.manual && (t.kind !== 'edit' || !ok)) {
			this.lastCustomer = t;
			this.pendingJourneys = Math.max(0, this.pendingJourneys - 1);
			this.pendingCustomer = this.pendingJourneys > 0;
			this.practiceReplies.push(t);
			if (this.practiceReplies.length > 5) this.practiceReplies.shift();
		}
		if (this.incident && t.kind === 'read' && inWindow(this.incident, t.start)) {
			this.impact.reads++;
			if (ok && t.ms <= 200) this.impact.onTime++;
			if (
				!this.incidentExample ||
				(!ok && this.incidentExample.ok) ||
				(ok === this.incidentExample.ok && t.ms > this.incidentExample.ms)
			)
				this.incidentExample = t;
		}
		if (t.kind === 'read' && ok && t.ms <= 200) this.onTime++;
		if (t.kind === 'author') {
			this.authorReads++;
			if (!ok || t.version < t.expected || (!!t.expectedDataset && t.expectedDataset !== t.dataset)) this.stale++;
			this.lastAuthor = t;
			this.note(
				'AUTHOR',
				ok
					? 'Read version ' + t.version + ' after saving v' + t.expected + '.'
					: 'Author read failed.',
				t,
			);
		}
		if (
			t.kind === 'read' &&
			(!this.worst || (!ok && this.worst.ok) || (ok === this.worst.ok && t.ms > this.worst.ms))
		)
			this.worst = t;
		if (t.id % 23 === 0 || t.kind !== 'read') {
			this.traces.unshift(t);
			if (this.traces.length > 40) this.traces.pop();
		}
	}
	private sampleMonitor(event: Factory['incident']) {
		const time = this.time;
		const sample = this.publicSample;
		this.latestStale = sample.stale;
		this.latestPromise.met = sample.met;
		this.latestPromise.completed = sample.completed;
		const offline = this.service.phase === 'offline';
		if (offline) this.monitor.observe(time, {
			key: 'service', message: 'The public service is offline.',
			target: 'node:clients', critical: true,
		});
		else if (this.deliveredReads) this.monitor.resolve(time, 'service', 'The public service is serving reads again.');

		if (event?.target && time > event.start && time < event.end) this.monitor.observe(time, {
			key: 'incident',
			message: event.label + (event.kind === 'disk-pressure' ? ' is slowed by compaction.' : ' is offline.'),
			target: 'node:' + event.target, critical: true,
		});
		else if (event && time >= event.end) this.monitor.resolve(time, 'incident', event.label + ' recovered.');

		if (!offline && sample.missed && sample.slow) {
			const trace = sample.slow;
			this.lastDeadlineRead = trace;
			const longest = trace.steps.reduce((worst, step) => step.wait >= worst.wait ? step : worst, trace.steps[0]);
			const bottleneck = longest?.wait ? longest.node : undefined;
			this.monitor.observe(time, {
				key: 'deadline', message: sample.missed + ' of ' + sample.completed + ' public reads missed their 200 ms deadline.',
				target: bottleneck ? 'node:' + bottleneck : 'trace:slow',
				detail: trace.failure ?? (longest?.wait ? longest.name + ' · ' + longest.wait + ' ms waiting on the sampled read.' : undefined),
			});
		} else if (sample.completed && !sample.missed) this.monitor.resolve(time, 'deadline', 'All sampled public reads met their deadline.');
		if (sample.stale) this.monitor.observe(time, {
			key: 'freshness', message: sample.stale + ' of ' + this.deliveredReads + ' public replies returned stale data.',
			target: 'trace:stale', detail: this.lastStaleRead?.cacheLookup?.outcome === 'hit'
				? 'A cached copy was still within its lifetime. Inspect its version and time left.'
				: 'Compare the reply with the latest acknowledged version when the read began.',
		});
		else if (this.deliveredReads) this.monitor.resolve(time, 'freshness', 'All public replies in the last second were fresh.');
		sample.completed = sample.met = sample.missed = sample.stale = 0;
		sample.slow = null;
	}
	private links!: RequestLinks;
	private web!: Stations;
	/** Job queues and worker slots, for floors that queue background work such as transcodes. */
	/** Jobs waiting in every job queue on the board, not yet picked up by a worker. */
	queuedJobs() {
		let n = 0;
		for (const node of this.board.nodes) if (node.kind === 'broker') n += this.jobs.depth(node.id);
		return n;
	}
	/** Jobs the queues set aside for good, and how long the oldest queued job or uncounted view has waited. */
	get deadLetters() { return this.jobs.deadLetters; }
	lag() { return Math.max(this.jobs.lag(this.engine.now), this.views.lag(this.engine.now)); }
	/** Sets the share of messages each named cable loses, either way, from now on. Cables not named lose nothing. */
	setLinkLoss(losses: readonly { readonly from: string; readonly to: string; readonly share: number }[]) {
		const named = new Set<string>();
		for (const { from, to, share } of losses) {
			this.engine.linkLoss.set(from, to, share);
			this.engine.linkLoss.set(to, from, share);
			named.add(from + '>' + to).add(to + '>' + from);
		}
		this.engine.linkLoss.clear(named);
	}
	private readonly jobs = new MediaJobs(() => this.engine.allocateId(), (job, slot, at) => this.workloadPickup?.(job, slot, at));
	/** The fetches caches have under way and who waits on each. */
	private flights = new Map<string, Flight>();
	/** The row locks of every database: when each row is next free. */
	private readonly locks = new LockReservations();
	/** View counters: the batches event logs hold, for floors that count views. */
	private readonly views = new ViewCounts(() => this.engine.allocateId());
	private sendReplication = (source: string, target: string, at: number) => {
		const end = this.links.send(source, target, at, at + 5000);
		if (end !== null) {
			this.traffic.count(source + '>' + target);
			this.traffic.leg(this.traffic.background(), source, target, at, end);
		}
		return end;
	};
	private advanceRecords(at: number) {
		this.records.advance(at, this.board, undefined, undefined, this.sendReplication);
	}
	private request(
		kind: Trace['kind'],
		key: number,
		at: number,
		expected = 1,
		manual = false,
		headline?: string,
		probeAt?: number,
		expectedDataset?: string,
		idempotencyKey?: string,
		audienceAt?: number,
		cls?: number,
	) {
		const t: Trace = {
			id: this.engine.allocateId(), expectedDataset, idempotencyKey, audienceAt,
			probeAt,
			kind,
			key,
			start: at,
			steps: [],
			version: 0,
			expected,
			ms: 0,
			ok: false,
			manual,
			headline,
		};
		const requestClass = cls === undefined ? undefined : this.workload?.classes?.[cls];
		if (requestClass) {
			t.cls = requestClass.id;
			t.op = requestClass.op;
			t.sizeMB = requestClass.sizeMB;
			if (requestClass.rows) t.rows = requestClass.rows;
			if (requestClass.sources) t.sources = requestClass.sources;
			if (requestClass.lockMs) t.lockMs = requestClass.lockMs;
			if (requestClass.op === 'post') { t.fanOut = requestClass.fanOut ?? 1; t.workMs = requestClass.workMs; t.lane = requestClass.lane; }
			if (requestClass.column) { t.column = requestClass.column; t.tableRows = requestClass.keys; }
			if (requestClass.op === 'render') {
				t.lane = requestClass.lane;
				t.workMs = requestClass.workMs;
				t.waits = requestClass.waits;
			}
			this.workloadStarted?.(t);
		}
		if (!manual && (kind === 'read' || kind === 'edit'))
			this.recentAudience.offer(kind === 'read' ? 'public' : 'author', at);
		if (kind === 'read' && (!t.op || t.op === 'page')) {
			this.records.trackRead(t, this.sharedPublication);
			this.reads++;
			if (!manual && !this.workload) this.surges.offered(at);
		}
		if (this.service.phase === 'offline') return this.finish(t, at, false);
		if (this.ingress) {
			const line = this.ingress.admit(at);
			if (!line) return this.fail(t, at, 'No public fiber took the request: the address its resolver holds is down or full.');
			t.ingressId = line.id;
			const ingress = this.graph.machine(line.id);
			t.steps.push({ name: ingress?.label ?? line.id, node: line.id, kind: ingress?.kind, wait: Math.round(line.arrival - at) });
			this.traffic.stay(t, line.id, at, line.arrival);
			this.engine.schedule(line.arrival, { kind: 'ingress', trace: t, id: line.id });
			return;
		}
		const c = this.board.nodes.find((n) => n.kind === 'client');
		if (!c) return this.finish(t, at, false);
		t.steps.push({ name: c.label, node: c.id, kind: c.kind, wait: 0 });
		this.web.enter(t, c, at);
	}

	private faultGraph!: Connections;
	offline(id: string, at = this.engine.now) {
		return this.faults.down(id, at);
	}
	condition(id: string) {
		if (this.offline(id)) return 'Offline';
		if (this.faults.throttled(id, this.time * 1000)) return 'Throttled';
		const refused = this.states.get(id)?.refusals;
		if (refused && refused.second >= this.time - 1) return 'Refusing connections';
		const unwritten = this.writeBuffers.get(id)?.size;
		if (unwritten) return unwritten + (unwritten === 1 ? ' edit' : ' edits') + ' not yet in the database';
		return '';
	}
	defaultHeadline(version: number) {
		const title = this.offer.headline ?? 'Lunar field notebook';
		return version === 1 ? title : title + ' · Edition ' + version;
	}
	customer(kind: Trace['kind'], headline?: string, key = 0, token?: string, count: 1 | 5 = 1) {
		if (this.pendingCustomer) return;
		this.pendingCustomer = true;
		this.pendingJourneys = count;
		this.practiceReplies.length = 0;
		for (let i = 0; i < count; i++)
			this.engine.apply({kind:'start', op:kind, key, manual:true, headline:headline?.trim(),
				token: count === 1 ? token : kind === 'edit' ? 'burst-' + this.arrivals + '-' + i : undefined});
	}
	/** Simulates one whole second, finishing the current one when the clock stands inside it. */
	tick(traffic: 'live' | 'manual' = 'live') {
		this.advanceTo((this.time + 1) * 1000, traffic);
	}
	/**
	 * Runs the simulation up to `until` ms. A second's arrivals are scheduled when the clock enters it and its
	 * statistics close when the clock reaches its end, both as events of the one world, so stopping inside a
	 * second changes no outcome. A second that ends exactly at `until` is closed; the next has not begun.
	 * Returns how many seconds closed.
	 */
	advanceTo(until: number, traffic: 'live' | 'manual' = 'live') {
		this.openTraffic = traffic;
		return this.engine.advanceTo(until);
	}
	/**
	 * Puts a live edit of the board, or a change of the outages in force, into effect now rather than at the next
	 * second. Requests already on their way keep the route they took.
	 */
	rewire() {
		if (!this.engine.opened) return;
		this.route();
		this.connect(this.time, true);
	}
	/** Reads the installed board into the routes in force, and those in force while the incident's target is out. */
	private route() {
		this.graph = new Connections(this.board);
		this.faultGraph = this.incident ? new Connections(this.board, null, id => this.faults.strikes(id)) : this.graph;
		this.outageGraphs.clear();
	}
	/** The routes in force while `outage`'s site is down, read once per routing change. */
	private readonly outageGraphs = new Map<SiteOutage, Connections>();
	private outageGraph(outage: SiteOutage) {
		let graph = this.outageGraphs.get(outage);
		if (!graph) this.outageGraphs.set(outage, graph = new Connections(this.board, null, undefined, id => outage.machines.has(id)));
		return graph;
	}
	private openSecond(traffic: 'live' | 'manual'): SecondPlan {
		this.surges.activate(this.time, this.board);
		this.route();
		this.prunePools();
		const sec = this.time;
		this.ingress?.begin(this.board, node => this.graph.from(node.id).length > 0 && !this.faults.down(node.id, sec * 1000), sec);
		const event = this.incident;
		if (event?.target && sec === event.start)
			this.note('INCIDENT', event.label + (event.kind === 'disk-pressure'
				? ' entered compaction. Throughput at 50%.'
				: ' lost power. In-flight requests can fail.'));
		const peak = this.surges.peak(sec);
		const publicTraffic = this.service.phase !== 'preparing' && traffic === 'live';
		const offset = this.surges.start === null ? -1 : sec - this.surges.start;
		const count = publicTraffic ? (this.workload?.readsPerSecond() ?? rate(sec, this.offer, peak, offset)) : 0;
		const hot = this.workload?.hot ?? this.offer.hot;
		this.surges.sampleCost(sec, this.board, true);
		for (let i = 0; i < count; i++) {
			const at = 1000 * (sec + i / count),
				key = this.engine.random() < hot ? 0 : 1 + Math.floor(this.engine.random() * this.offer.keys);
			this.engine.schedule(at, { kind: 'start', op: 'read', key });
		}
		if (publicTraffic && this.workload?.classes) this.scheduleClasses(sec, this.workload.classes);
		if (publicTraffic && this.workload?.script)
			for (const request of this.workload.script)
				if (request.at >= sec * 1000 && request.at < (sec + 1) * 1000)
					this.engine.schedule(request.at, { kind: 'start', op: request.op ?? 'read', key: request.key });
		const author = this.workload
			? publicTraffic && !!this.workload.authorEvery && this.service.elapsed % this.workload.authorEvery === 0
			: editOffsets.includes(offset);
		if (author) {
			const at = sec * 1000 + editDelayMs;
			this.engine.schedule(at, {kind:'start', op:'edit', key:0, probeAt:this.workload ? undefined : at});
		}
		if (offset === 0) this.note('SURGE', 'Featured traffic has arrived.');
		if (offset === surgeLength) this.note('TRAFFIC', 'Traffic returned to baseline.');
		this.connect(sec);
		this.advanceRecords(sec * 1000);
		this.dropMemory(sec * 1000);
		this.web.wake(sec * 1000);
		return { count, offset, event };
	}
	/**
	 * Schedules second `sec`'s requests of each class, evenly spaced. Each class draws its keys from a random stream
	 * of its own, so a level's classes never shift the draws of the publishing traffic or of each other.
	 */
	private scheduleClasses(sec: number, classes: readonly RequestClass[]) {
		for (let ci = 0; ci < classes.length; ci++) {
			const c = classes[ci], parts = partialRushes(c, sec);
			let count = classArrivals(c, sec);
			for (const part of parts) count -= part.count;
			const draw = this.engine.stream('class:' + c.id);
			const start = (at: number) => {
				const key = draw() < c.hot ? 0 : 1 + Math.floor(draw() * c.keys);
				this.engine.schedule(at, { kind: 'start', op: c.write || c.op === 'post' ? 'edit' : 'read', key, cls: ci });
			};
			for (let i = 0; i < count; i++) start(1000 * sec + Math.floor(1000 * (i + (ci + 1) / (classes.length + 1)) / count));
			// A rush that covers part of the second arrives inside the part it covers.
			for (const { count: n, span: [a, b] } of parts)
				for (let i = 0; i < n; i++) start(Math.floor(1000 * (a + (b - a) * (i + (ci + 1) / (classes.length + 1)) / n)));
		}
	}
	/** Puts the stations on the routes in force for the second `sec`. `resume` continues a second already under way. */
	private connect(sec: number, resume = false) {
		this.links = new RequestLinks(this.board, this.records.state.wires ??= {}, (sec + 1) * 1000, resume);
		this.jobs.sync(this.board, this.graph);
		// An outage that has just become known cuts short the jobs that will still be running when it starts.
		this.jobs.foresee(this.engine.now, (id, from, until) => this.faults.lostAt(id, from, until),
			(at, node) => this.engine.schedule(at, { kind: 'due', node }));
		const routes = (at: number) => {
			const outage = this.faults.outageAt(at);
			return outage ? this.outageGraph(outage) : this.faults.rerouted(at) ? this.faultGraph : this.graph;
		};
		const installed = this.graph, faults = this.faults, engine = this.engine, outageGraph = (o: SiteOutage) => this.outageGraph(o);
		// While a whole site is down, every machine sees the routes around it, not just the forwarders. Only a floor
		// with a drill reads its graph through the clock; any other keeps the installed graph as a plain field.
		const live = <H extends { graph: Connections }>(host: H): H => {
			if (faults.outages.length) Object.defineProperty(host, 'graph', {
				get: () => {
					const outage = faults.outageAt(engine.now);
					return outage ? outageGraph(outage) : installed;
				},
			});
			return host;
		};
		this.web = new Stations(live({
			graph: installed,
			jobs: this.jobs,
			views: this.views,
			board: this.board, links: this.links, records: this.records, receipts: this.receipts,
			sharedPublication: this.sharedPublication,
			route: routes,
			cursor: id => this.state(id).forwarded++,
			cache: id => this.state(id).cache, cacheMeter: id => this.cacheMeter(id),
			advanceRecords: at => this.advanceRecords(at), online: (id, at) => !this.offline(id, at), deadline: () => Infinity,
			schedule: (at, e) => this.engine.schedule(at, e),
			process: (trace, node, at, hop) => this.step(trace, node, at, hop),
			split: trace => this.split(trace),
			gather: (trace, at, place) => this.gather(trace, at, place),
			claim: (trace, at) => this.claim(trace, at),
			trayId: () => this.engine.allocateId(),
			lostAt: (id, from, until) => this.faults.lostAt(id, from, until),
			locks: this.locks,
			flights: this.flights,
			finish: (trace, at, ok) => {
				this.finish(trace, at, ok);
				if (trace.committed && trace.ok) this.engine.schedule(at + 4, { kind: 'start', op: 'author', key: trace.key,
					expected: trace.version, dataset: trace.dataset, manual: trace.manual, probeAt: trace.probeAt, audienceAt: trace.start });
			},
			traffic: this.traffic,
			linkLoss: engine.linkLoss,
			sent: key => this.traffic.count(key),
			replied: link => this.traffic.countReply(link.from + '>' + link.to),
			lookup: (trace, hit, cache, at) => {
				if (trace.kind !== 'read') return;
				let window = this.cacheWindows.get(cache);
				if (!window) this.cacheWindows.set(cache, window = new CacheWindow());
				window.record(Math.floor(at / 1000), hit);
				if (trace.manual) return;
				if (hit) this.lastCacheHit = trace;
				else if (this.surges.peak(trace.start / 1000)) this.surges.counts.cacheMisses++;
			},
			commit: (trace, replay) => this.note('WRITE', replay ? 'Returned the original commit.' : 'Author saved record v' + trace.version + '.', trace),
			writeBuffer: id => this.writeBuffer(id),
			invalidated: (_, at) => { if (this.surges.peak(at / 1000)) this.surges.counts.invalidations++; },
			lost: (cache, writes) => this.loseWrites(cache, writes),
		}), this.workload?.operations ? stationsFor(this.workload.operations) : webStation);
	}
	private closeSecond(sec: number, { count, offset, event }: SecondPlan) {
		this.recordDatabasePeak(sec);
		this.recentAudience.advance(this.time);
		if (event?.target && this.time === event.end)
			this.note('RECOVERY', event.label + ' returned to full service.');

		// Allow the final arrivals to reach their 200 ms deadline before scoring.
		if (offset === surgeLength && this.surges.start !== null) {
			this.surges.finish(this.offer);
			const missed = this.surges.last!.missed;
			this.note(
				'SURGE',
				missed.length ? 'Missed surge · ' + missed.join(' · ') : 'Scenario complete.',
			);
			this.surges.schedule(
				this.surges.start + 60,
				this.board,
				this.offer,
				this.forecastSeed + this.time,
			);
		}
		this.samples.sort((a, b) => a - b);
		this.p95 = this.samples[Math.ceil(this.samples.length * 0.95) - 1] ?? null;
		this.served = this.recentDone ? 100 * (1 - this.recentFailed / this.recentDone) : 0;
		this.lastRate = count;
		this.lastThroughput = this.deliveredReads;
		sampleService(this.service, this.deliveredReads);
		this.sampleMonitor(event);
		this.deliveredReads = 0;
		for (const state of this.states.values()) {
			state.incoming = state.arrivals;
			state.arrivals = 0;
		}
		this.history.push({
			rate: count,
			latency: this.p95,
			success: this.served,
			cost: hourly(this.board),
		});
		if (this.history.length > 60) this.history.shift();
		this.samples.length = 0;
		this.recentFailed = 0;
		this.recentDone = 0;
		this.traffic.roll();
		if (sec % 8 === 0) this.note('TRAFFIC', count + ' requests/s entering the network.');
	}
}
