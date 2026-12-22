import { postgresReading } from '../stations/postgres';
import { walkOf } from '../stations/trays';
import { busyLanes, queuedTasks } from './machine-service';
import { DatabaseWindow, type DatabaseActivity } from './database-window';
import type { WebEvent } from './request-path';
import type { Capacity, MachineState } from '../engine/kernel';
import { Faults, type SiteOutage } from '../engine/faults';
import { Stations } from '../engine/stations';
import { webStation } from './web-application';
import { RequestLinks } from './request-links';
import { MediaJobs } from './media-jobs';
import { ViewCounts } from './view-counts';
import { LockReservations } from '../resources/locks';
import { Engine } from '../engine/engine';
import { Records, newStorage } from './records';
import { Connections } from './connections';
import type { PublicIngress } from './public-ingress';
import { isPooler, serviceCapacity, type Board, type Machine } from './topology';
import { classArrivals, partialRushes, type RequestClass, type Trace } from './workload';
import { CacheWindow, type CacheReading } from './cache-window';
import { Users, newUsers } from './users';
import { drawRow } from '../resources/statement';
import type { Row } from '../resources/rows';
import { appPoolSize, ConnectionPool, coresPerLevel, defaultMaxConnections, defaultPooler, efficientConnectionsPerLevel, type ConnectionReading } from './connection-pool';
import { asyncAccess, compareValues, primaryFields, tableOf } from '../resources/store-model';
import { databaseRow, dataPageSize, rowKeys, type DataEntry, type GraphView } from './store-reading';
const maxQueueWaitMs = 2000;

type Scheduled = WebEvent
	| { kind: 'pool-outage' }
	| { kind: 'start'; op: Trace['kind']; key: number; expected?: number; dataset?: string; cls?: number; user?: number; body?: Row }
	| { kind: 'ingress'; trace: Trace; id: string };

interface FactoryWorkload {
	/** Request classes the level sends every second, such as watch pages, video segments and uploads. */
	readonly classes: readonly RequestClass[];
	/** Whole sites the level takes down in turn, such as a zone drill. */
	readonly outages: readonly SiteOutage[];
}

export class Factory {
	/**
	 * The clock, event queue and packet record. A simulated second is one of its intervals: the engine opens it
	 * (arrivals are scheduled and the routes in force are read from the board) and closes it (the cables' flow is rolled).
	 */
	private readonly engine: Engine<Scheduled, undefined, MachineState>;
	private get time() { return this.engine.interval; }
	private get arrivals() { return this.engine.issued; }
	private records: Records;
	/** The floor's customers and what they remember, on a floor with a population. */
	private users?: Users;
	workloadReplyObserved?: (trace: Trace) => void;
	traces: Trace[] = [];
	/** Every request, reply and background message as it crosses cables and waits at machines. */
	get traffic() { return this.engine.traffic; }
	/** Messages sent on each cable in the last simulated second. */
	get flow() { return this.traffic.flow; }
	/** Replies carried on each cable in the last simulated second. */
	get replyFlow() { return this.traffic.replyFlow; }
	private get states() { return this.engine.states; }
	/** Edits each write-behind cache has acknowledged but not yet written to its database. */
	/** Recent reader lookups per cache, for the floor's hit-ratio bar. */
	private cacheWindows = new Map<string, CacheWindow>();
	/** Connection pools keyed `caller>database`: each app's own pool, or a PgBouncer's server pool. */
	private pools = new Map<string, ConnectionPool>();
	/** Recent queries per database, for its inspector readings. */
	private dbWindows = new Map<string, DatabaseWindow>();

	/** The outages in force. */
	private readonly faults = new Faults(() => this.workload.outages);
	/** What stations reserve service on. */
	private readonly capacity: Capacity = {
		faults: this.faults,
		machine: id => this.state(id),
		second: () => this.time,
		patience: trace => trace.start + maxQueueWaitMs,
		pool: (caller, db, shape) => this.connectionPool(caller + '>' + db, shape),
		activeConnections: (db, at) => this.activeConnections(db, at),
		opened: db => this.opened(db),
		window: db => this.databaseWindow(db),
	};

	constructor(
		public board: Board,
		seed: number,
		private readonly workload: FactoryWorkload,
		private readonly ingress?: PublicIngress,
	) {
		this.engine = new Engine<Scheduled, undefined, MachineState>({
			open: () => this.openSecond(),
			close: () => this.closeSecond(),
			handle: (at, event) => this.dispatch(at, event),
		}, seed);
		this.records = new Records(newStorage());
		if (board.users) this.users = new Users(board.users, newUsers());
	}
	/** Everything a fresh Factory on the same board needs to continue this run, at any moment of the clock. */
	checkpoint() {
		const clock = this.engine.checkpoint();
		return structuredClone({
			now: clock.now,
			windows: { database: [...this.dbWindows].map(([id, window]) => [id, window.save()] as const),
				cache: [...this.cacheWindows].map(([id, window]) => [id, window.save()] as const) },
			rng: clock.random,
			streams: clock.streams,
			arrivals: this.arrivals,
			ingress: this.ingress?.checkpoint(),
			storage: this.records.state,
			states: [...this.states].map(([id, s]) => ({id, ...s, cache: [...s.cache]})),
			scheduled: clock.events,
			pools: [...this.pools].map(([key, pool]) => [key, pool.save()] as const),
			telemetry: { traces: this.traces, flow: [...this.flow], replyFlow: [...this.replyFlow],
				counting: this.traffic.counting(), active: this.traffic.saveActive(clock.now) },
			forks: [...this.forks],
			jobs: this.jobs.save(),
			views: this.views.save(),
			locks: this.locks.save(clock.now),
			users: this.users?.state,
		});
	}
	restore(data: ReturnType<Factory['checkpoint']>) {
		if (
			!Number.isFinite(data?.now) ||
			data.now < 0 ||
			!Number.isSafeInteger(data.arrivals) ||
			!Number.isSafeInteger(data.rng)
		)
			return;
		try {
			data = structuredClone(data);
			this.engine.restore({
				now: data.now, nextId: data.arrivals + 1, random: data.rng, streams: data.streams,
				events: data.scheduled,
			}, new Map(data.states.map(s => [s.id, { ...s, cache: new Map(s.cache) }])));
		} catch {
			return;
		}
		this.traffic.clear();
		this.dbWindows = new Map(data.windows.database.map(([id, saved]) => [id, DatabaseWindow.restore(saved)]));
		this.cacheWindows = new Map(data.windows.cache.map(([id, saved]) => [id, CacheWindow.restore(saved)]));
		if (data.ingress) this.ingress?.restore(data.ingress);
		this.records = new Records(data.storage);
		this.pools = new Map(data.pools.map(([key, saved]) => [key, ConnectionPool.restore(saved)]));
		this.traces = data.telemetry.traces.slice(0, 40);
		this.traffic.restoreMeters(data.telemetry.flow, data.telemetry.replyFlow, data.telemetry.counting);
		this.traffic.restoreActive(structuredClone(data.telemetry.active), data.now);
		this.forks = new Map(data.forks);
		// Rebind the actual live walks after the engine has cloned the clock and machine memories.
		for (const state of this.states.values()) {
			if (state.deck) for (const tray of Object.values(state.deck.trays)) this.traffic.restoreWalk(walkOf(tray));
			if (state.postgres) {
				for (const job of state.postgres.jobs) this.traffic.restoreWalk(job.trace.walk);
				for (const call of state.postgres.pending) this.traffic.restoreWalk(call.trace.walk);
			}
		}
		for (const fork of this.forks.values()) for (const t of Object.values(fork.parked)) this.traffic.restoreWalk(t.walk);
		this.engine.eachPending(e => { if ('trace' in e) this.traffic.restoreWalk(e.trace.walk); });
		this.jobs.restore(data.jobs);
		this.views.restore(data.views);
		this.locks.restore(data.locks);
		if (this.board.users) this.users = new Users(this.board.users, data.users ?? newUsers());
		// A save taken inside a second resumes on that second's routes, which only its opening builds.
		if (this.engine.opened) {
			this.route();
			this.connect(this.time, true);
		}
	}

	private state(id: string) {
		let s = this.states.get(id);
		if (!s) {
			s = { free: 0, forwarded: 0, cache: new Map() };
			this.states.set(id, s);
		}
		return s;
	}
	/** The share of the machine's cores at work right now: 0 when idle, 1 when every core is busy. */
	utilization(id: string) {
		const p = this.states.get(id), now = this.engine.now;
		// A job worker is as busy as its slots are full.
		const n = this.graph?.machine(id);
		if (n?.kind === 'encoder') return this.jobs.load(id, now);
		// A server platform is as busy as its modules are full.
		const load = n && this.web?.load(n, now);
		if (load) return load.busy;
		if (!p) return 0;
		return p.lanes?.length ? busyLanes(p, now) / p.lanes.length : p.free > now ? 1 : 0;
	}
	queue(n: Machine) {
		const load = this.web?.load(n, this.engine.now);
		if (load) {
			let waiting = load.waiting;
			if (n.program) for (const state of this.states.values()) waiting += state.postgres?.waiting[n.id] ?? 0;
			return waiting;
		}
		return queuedTasks(this.states.get(n.id), serviceCapacity(n), this.engine.now);
	}
	/** Reader hits and misses at a cache over the last few seconds, or undefined before its first lookup. */
	cacheReading(id: string): CacheReading | undefined {
		return this.cacheWindows.get(id)?.read(this.time);
	}
	/** A machine without power keeps nothing it held in memory: a cache that is offline restarts empty. */
	private dropMemory(at: number) {
		for (const n of this.board.nodes) if (this.offline(n.id)) this.web.powerLost(n, at);
	}
	/** Reads the selected store without issuing a request or touching its eviction order. */
	dataPage(id: string, page: number, searchable = false, graphView: GraphView = 'all') {
		const db = this.board.nodes.find(n => n.id === id);
		const table = db && tableOf(db, this.board);
		const rows: DataEntry[] = [];
		let total = 0;
		const add = (read: () => DataEntry) => {
			const n = total++;
			if (n >= page * dataPageSize && rows.length < dataPageSize) rows.push(read());
		};
		const now = this.engine.now;
		if (db?.kind === 'cache') {
			const cache = this.states.get(id)?.cache;
			if (cache) for (const key of [...cache.keys()].sort()) {
				const entry = cache.get(key)!;
				if (entry.expires > now) add(() => ({ key, version: entry.record.version, values: entry.record.values, expiresIn: entry.expires - now }));
			}
		}
		if (db?.kind === 'primary') {
			const ordered = table && db.storeModel === 'cassandra' ? [...rowKeys(db, table, this.records)].map(key =>
				({ key, row: databaseRow(db, table, key, this.board, this.records)?.values })) : undefined;
			const config = db.storeConfig;
			const partition = table ? [config?.partition ?? table.key, config?.bucket].filter((field): field is string => !!field) : [];
			const sort = config?.sort;
			ordered?.sort((a, b) => {
				for (const field of partition) {
					const order = compareValues(a.row?.[field], b.row?.[field]);
					if (order) return order;
				}
				return sort ? compareValues(a.row?.[sort], b.row?.[sort]) * (config?.descending ? -1 : 1) : a.key - b.key;
			});
			for (const key of ordered?.map(entry => entry.key) ?? rowKeys(db, table, this.records)) {
				const at = searchable && asyncAccess(db) ? now : undefined;
				const stored = this.records.peek(id, key, at);
				if (stored?.deleted || (!stored && (!table || db.emptyStore || key < 0 || key >= table.rows))) continue;
				const graph = graphView !== 'all' && db.storeModel === 'neo4j' && table
					? databaseRow(db, table, key, this.board, this.records, at) : undefined;
				if (graph && (graph.values.from !== undefined && graph.values.to !== undefined) !== (graphView === 'relationships')) continue;
				add(() => {
					const row = graph || (table && databaseRow(db, table, key, this.board, this.records, at));
					const visible = !searchable && asyncAccess(db) ? this.records.peek(id, key, now) : undefined;
					const seeded = !!table && !db.emptyStore && key >= 0 && key < table.rows;
					const values = row ? row.values : stored?.values;
					const named = db.storeModel === 'dynamodb' && table && values
						? primaryFields(db, table).map(field => values[field]).join(' / ') : String(key);
					return { key: named, address: key, version: stored?.version ?? 1, values,
						partition: db.storeModel === 'cassandra' && values ? partition.map(field => values[field]).join(' / ') : undefined,
						visibleVersion: !searchable && asyncAccess(db) && !visible?.deleted ? visible?.version ?? (seeded ? 1 : undefined) : undefined };
				});
			}
		}
		return { rows, total, now, table, model: db?.storeModel };
	}
	storePopulated(id: string) {
		const node = this.board.nodes.find(n => n.id === id), table = node && tableOf(node, this.board);
		return !!(table?.rows && !node?.emptyStore) || !!this.records.keys(id).length;
	}
	hasStoredField(id: string, field: string) { return this.records.hasValue(id, field); }
	private graph!: Connections;
	/** A database's open connections, pool sizes and the pools' recent pressure, for inspectors and the floor. */
	connectionReading(id: string): ConnectionReading | undefined {
		// The clock can be paused before a second opens, with edits already on the board.
		const graph = this.engine.opened ? this.graph : new Connections(this.board);
		const n = graph.machine(id);
		if (!n) return undefined;
		if (n.program) {
			const pools = [], seen = new Set<string>();
			let opened = 0, busy = 0, waited = 0, timeouts = 0;
			const limit = n.poolSize ?? appPoolSize;
			for (const db of graph.from(id)) {
				if (!db.postgres || seen.has(db.id)) continue;
				seen.add(db.id);
				const pool = this.pools.get(id + '>' + db.id);
				const active = pool?.inUse(this.engine.now) ?? 0;
				pools.push({ id: db.id, opened: pool?.opened ?? 0, busy: active, limit,
					waiting: this.states.get(db.id)?.postgres?.waiting[id] ?? 0 });
				opened += pool?.opened ?? 0;
				busy += active;
				waited += pool?.waited ?? 0;
				timeouts += pool?.timeouts ?? 0;
			}
			return { pools, opened, busy, limit, waited, timeouts };
		}
		if (isPooler(n)) {
			let busy = 0, opened = 0, waited = 0, timeouts = 0, size = 0;
			for (const [key, pool] of this.pools) if (key.startsWith(id + '>')) {
				busy += pool.inUse(this.engine.now); opened += pool.opened; waited += pool.waited; timeouts += pool.timeouts; size += pool.size;
			}
			return { opened, busy, limit: size || (n.connections ?? defaultPooler).pool, waited, timeouts };
		}
		if (n.kind !== 'primary') return undefined;
		let busy = 0, waited = 0, timeouts = 0;
		for (const [key, pool] of this.pools) if (key.endsWith('>' + id)) {
			busy += pool.inUse(this.engine.now); waited += pool.waited; timeouts += pool.timeouts;
		}
		const refused = this.states.get(id)?.refusals;
		return { opened: this.opened(id), busy, postgres: n.postgres ? postgresReading(this.states.get(id)?.postgres, this.engine.now) : undefined, limit: n.maxConnections ?? defaultMaxConnections, waited, timeouts,
			refused: refused && refused.second >= this.time - 3 ? refused.count : 0,
			database: { cores: coresPerLevel * n.level, efficient: efficientConnectionsPerLevel * n.level,
				activity: this.databaseActivity(n, this.time) } };
	}
	private databaseActivity(n: Machine, second: number, span = 3): DatabaseActivity {
		return this.dbWindows.get(n.id)?.read(second, coresPerLevel * n.level, span) ?? { asked: 0, answered: 0, coresBusy: 0, speed: 100 };
	}
	private databaseWindow(id: string) {
		let window = this.dbWindows.get(id);
		if (!window) this.dbWindows.set(id, window = new DatabaseWindow());
		return window;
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
	private opened(db: string) {
		let opened = 0;
		for (const [key, pool] of this.pools) if (key.endsWith('>' + db)) opened += pool.opened;
		return opened;
	}
	/** Closes pools whose caller no longer reaches the database, so their connections stop counting. */
	private prunePools() {
		for (const key of this.pools.keys()) {
			const split = key.indexOf('>');
			const caller = key.slice(0, split), db = key.slice(split + 1);
			if (!this.graph.from(caller).some(m => m.id === db) || this.offline(caller) || this.offline(db)) {
				this.pools.delete(key);
			} else if (this.graph.machine(db)?.postgres) {
				const source = this.graph.machine(caller);
				if (source?.program) {
					const pool = this.pools.get(key)!;
					pool.size = source.poolSize ?? appPoolSize;
					pool.trim();
				}
			}
		}
	}
	private fail(t: Trace, at: number, reason: string) {
		t.failure = reason;
		this.finish(t, at, false);
	}
	private dispatch = (at: number, event: Scheduled) => {
		if (event.kind === 'pool-outage') {
			// A short interruption can fall entirely between two clock boundaries.
			this.prunePools();
			for (const [node, state] of this.states) if (state.postgres) this.web.dispatch(at, { kind: 'due', node });
			return;
		}
		if (event.kind === 'start') {
			this.request(event.op, event.key, at, event.expected, event.dataset, event.cls, event.user, event.body);
			return;
		}
		if (event.kind === 'ingress') {
			const t = event.trace;
			const fiber = this.graph.machine(event.id);
			if (!fiber || this.offline(event.id, at)) return this.fail(t, at, 'Public fiber unavailable.');
			return this.web.enter(t, fiber, at);
		}
		if (event.kind === 'failed') { this.finish(event.trace, at, false); return; }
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
			this.web.abandoned(waiting, at);
		}
	}
	private release(t: Trace, at: number) {
		const loan = t.lease;
		if (!loan) return;
		delete t.lease;
		const pool = this.pools.get(loan.from + '>' + loan.to);
		if (!pool?.release(t.id)) return;
		if (this.states.get(loan.to)?.postgres?.pending.length)
			this.engine.schedule(at, { kind: 'due', node: loan.to });
	}
	private finish(t: Trace, at: number, ok = true) {
		this.release(t, at);
		if (!ok && t.walk?.view.end === Infinity) this.web.abandoned(t, at);
		if (t.root !== undefined && !this.settle(t, at, ok)) return;
		// A feed copy its worker could not write is lost work, counted with the jobs the queues gave up on.
		if (t.op === 'store' && !ok && t.kind === 'edit') this.jobs.lose();
		// A batch of views that never reached its store carries them no further.
		if (t.op === 'count' && !ok) this.views.counted(t);
		t.finishedAt = at;
		t.ms = Math.round(at - t.start);
		this.traffic.end(t.id, at, !ok);
		t.ok = ok;
		this.records.observeReply(t);
		if (t.cls !== undefined) this.users?.observe(t, this.table(t.table));
		this.workloadReplyObserved?.(t);
		if (t.id % 23 === 0 || t.kind !== 'read') {
			this.traces.unshift(t);
			if (this.traces.length > 40) this.traces.pop();
		}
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
	private readonly jobs = new MediaJobs(() => this.engine.allocateId());
	/** The fetches caches have under way and who waits on each. */
	/** The row locks of every database: when each row is next free. */
	private readonly locks = new LockReservations();
	/** View counters: the batches event logs hold, for floors that count views. */
	private readonly views = new ViewCounts(() => this.engine.allocateId());
	private table(name: string | undefined) {
		return name === undefined ? undefined : this.board.tables?.find(t => t.name === name);
	}
	private request(kind: Trace['kind'], key: number, at: number, expected = 1, expectedDataset?: string, cls?: number, user?: number, body?: Row) {
		const t: Trace = {
			id: this.engine.allocateId(), expectedDataset,
			kind,
			key,
			start: at,
			steps: [],
			version: 0,
			expected,
			ms: 0,
			ok: false,
		};
		const requestClass = cls === undefined ? undefined : this.workload.classes[cls];
		if (requestClass) {
			t.cls = requestClass.id;
			if (requestClass.endpoint) t.endpoint = requestClass.endpoint;
			if (requestClass.table) t.table = requestClass.table;
			if (user !== undefined) t.user = user;
			if (body) t.body = body;
			if (requestClass.queryValues) t.queryValues = requestClass.queryValues;
			if (requestClass.expectedKeys) t.expectedKeys = requestClass.expectedKeys;
			if (requestClass.expectedSeedValues) t.expectedSeedValues = true;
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
		}
		if (kind === 'read' && (!t.op || t.op === 'page')) this.records.trackRead(t);
		if (this.ingress) {
			const line = this.ingress.admit(at);
			if (!line) return this.fail(t, at, 'No public fiber took the request: the address its resolver holds is down or full.');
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

	offline(id: string, at = this.engine.now) {
		return this.faults.down(id, at);
	}
	condition(id: string) {
		if (this.offline(id)) return 'Offline';
		const refused = this.states.get(id)?.refusals;
		if (refused && refused.second >= this.time - 1) return 'Refusing connections';
		return '';
	}
	/**
	 * Runs the simulation up to `until` ms. A second's arrivals are scheduled when the clock enters it and its
	 * statistics close when the clock reaches its end, both as events of the one world, so stopping inside a
	 * second changes no outcome. A second that ends exactly at `until` is closed; the next has not begun.
	 * Returns how many seconds closed.
	 */
	advanceTo(until: number) {
		return this.engine.advanceTo(until);
	}
	/**
	 * Puts a live edit of the board, or a change of the outages in force, into effect now rather than at the next
	 * second. Requests already on their way keep the route they took.
	 */
	rewire() {
		if (!this.engine.opened) return;
		this.route();
		this.prunePools();
		this.connect(this.time, true);
		this.web.edited(this.engine.now);
	}
	/** Reads the installed board into the routes in force. */
	private route() {
		const before = this.graph;
		this.graph = new Connections(this.board);
		// A machine taken off the floor keeps nothing it held: the requests on it end there.
		if (before && this.web) for (const n of before.nodes) if (!this.graph.machine(n.id)) this.web.powerLost(n, this.engine.now);
		this.outageGraphs.clear();
	}
	/** The routes in force while `outage`'s site is down, read once per routing change. */
	private readonly outageGraphs = new Map<SiteOutage, Connections>();
	private outageGraph(outage: SiteOutage) {
		let graph = this.outageGraphs.get(outage);
		if (!graph) this.outageGraphs.set(outage, graph = new Connections(this.board, id => outage.machines.has(id)));
		return graph;
	}
	private openSecond(): undefined {
		this.route();
		this.prunePools();
		const sec = this.time;
		this.ingress?.begin(this.board, node => this.graph.from(node.id).length > 0 && !this.faults.down(node.id, sec * 1000));
		for (const outage of this.faults.outages) {
			if (outage.start > sec * 1000 && outage.start < (sec + 1) * 1000)
				this.engine.schedule(outage.start, { kind: 'pool-outage' });
		}
		this.scheduleClasses(sec, this.workload.classes);
		this.connect(sec);
		this.dropMemory(sec * 1000);
		this.web.wake(sec * 1000);
	}
	/**
	 * Schedules second `sec`'s requests of each class, evenly spaced. Each class draws its keys from a random stream
	 * of its own, so a level's classes never shift each other's draws.
	 */
	private scheduleClasses(sec: number, classes: readonly RequestClass[]) {
		for (let ci = 0; ci < classes.length; ci++) {
			const c = classes[ci], parts = partialRushes(c, sec);
			let count = classArrivals(c, sec);
			for (const part of parts) count -= part.count;
			const draw = this.engine.stream('class:' + c.id);
			const users = this.users, table = this.table(c.table), op = c.write || c.op === 'post' ? 'edit' : 'read';
			const start = (at: number) => {
				if (!users) {
					const key = draw() < c.hot ? 0 : 1 + Math.floor(draw() * c.keys);
					return this.engine.schedule(at, { kind: 'start', op, key, cls: ci });
				}
				// A customer saves into their own rows in turn and reads one of their own back.
				const hot = draw() < c.hot, user = hot ? 0 : Math.floor(draw() * users.population.count);
				const key = hot && table && !table.owner ? 0 : users.keyFor(user, op === 'edit', table, draw());
				const body = op === 'edit' && table ? drawRow(table, key, users.population, draw, c.writeFields) : undefined;
				this.engine.schedule(at, { kind: 'start', op, key, cls: ci, user, ...(body ? { body } : {}) });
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
			return outage ? this.outageGraph(outage) : this.graph;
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
			graph: installed, capacity: this.capacity,
			release: (trace, at) => this.release(trace, at),
			jobs: this.jobs,
			views: this.views,
			board: this.board, links: this.links, records: this.records,
			route: routes,
			cursor: id => this.state(id).forwarded++,
			cache: id => this.state(id).cache,
			online: (id, at) => !this.offline(id, at), deadline: () => Infinity,
			schedule: (at, e) => this.engine.schedule(at, e),
			process: (trace, node, at, hop) => this.web.arrive(trace, node, at, hop, this.capacity),
			split: trace => this.split(trace),
			gather: (trace, at, place) => this.gather(trace, at, place),
			claim: (trace, at) => this.claim(trace, at),
			trayId: () => this.engine.allocateId(),
			lostAt: (id, from, until) => this.faults.lostAt(id, from, until),
			memory: id => this.state(id),
			queued: id => { const n = this.graph.machine(id); return n ? this.queue(n) : 0; },
			locks: this.locks,
			finish: (trace, at, ok) => {
				this.finish(trace, at, ok);
				// The writer reads its save back, unless the floor's customers check their own saves or the floor made the save itself.
				if (trace.committed && trace.ok && !this.users && !trace.source) this.engine.schedule(at + 4, { kind: 'start', op: 'author', key: trace.key,
					expected: trace.version, dataset: trace.dataset });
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
			},
		}), webStation);
	}
	private closeSecond() {
		this.traffic.roll();
	}
}
