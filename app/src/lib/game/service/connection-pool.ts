import type { DatabaseActivity } from './database-window';
import { missedDeadline } from '../resources/deadline';

/** A pool as plain data: what a save holds. */
export interface SavedConnectionPool {
	size: number;
	/** null stands for an unbounded wait, which JSON cannot hold. */
	waitMs: number | null;
	/** When each open connection is next free. Its length is the number of open connections. */
	free: number[];
	/** Live connections with event-driven release. Each position is idle (null) or holds one packet ID. */
	sessions?: (number | null)[];
	/** When each caller that had to wait gets its connection, earliest first. Those already served are dropped as the list grows. */
	queue: number[];
	peakBusy: number;
	peakQueued: number;
	waited: number;
	timeouts: number;
	longestWait: number;
}

/** A single platform's pool for one destination. */
export interface PoolReading {
	readonly id: string;
	readonly opened: number;
	readonly busy: number;
	readonly waiting: number;
	readonly limit: number;
}
/** Connection totals for a platform, server or pooler. */
export interface ConnectionReading {
	pools?: PoolReading[];
	postgres?: { coresBusy: number; cpu: number; locks: number; disk: number; utilization: number };
	/** Connections held open: by a database's callers, or by PgBouncer to its databases. */
	opened: number;
	/** Of those, the ones running or queued for a query. */
	busy: number;
	/** max_connections for a database; the server pool size for PgBouncer. */
	limit: number;
	/** Queries that waited for a pooled connection, and those that gave up waiting, since the run began. */
	waited: number;
	timeouts: number;
	/** New connections a database refused in the last few seconds. */
	refused?: number;
	/** A database's cores, the busy connections it runs at full speed, and what it did over the last few seconds. */
	database?: { cores: number; efficient: number; activity: DatabaseActivity };
}

/**
 * A borrowed connection: `slot` is the open connection to reuse, or -1 when the caller must open a new one
 * (and the database must accept it) before the query can start.
 */
interface ConnectionGrant {
	readonly start: number;
	readonly slot: number;
}

/** The first index of `sorted` whose value is after `at`. */
function firstAfter(sorted: readonly number[], at: number) {
	let low = 0, high = sorted.length;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (sorted[mid] > at) high = mid;
		else low = mid + 1;
	}
	return low;
}

/**
 * A caller-side database connection pool, like pg.Pool in a Node.js process or PgBouncer's server pool.
 * Connections open lazily, up to `size`, and stay open once opened, so the database keeps counting them
 * even when idle. A query borrows one for its whole time at the database. When every open connection is
 * busy and the pool is full, callers wait for the first one to free, up to `waitMs`.
 *
 * Every pool in the game is this class. Its state is one plain object.
 */
export class ConnectionPool {
	private readonly state: SavedConnectionPool;

	constructor(size: number, waitMs: number);
	constructor(state: SavedConnectionPool);
	constructor(sizeOrState: number | SavedConnectionPool, waitMs = Infinity) {
		this.state = typeof sizeOrState === 'number' ? ConnectionPool.fresh(sizeOrState, waitMs) : sizeOrState;
	}

	/** A new pool's state. */
	static fresh(size: number, waitMs: number): SavedConnectionPool {
		return { size, waitMs: Number.isFinite(waitMs) ? waitMs : null, free: [], queue: [], peakBusy: 0, peakQueued: 0,
			waited: 0, timeouts: 0, longestWait: 0 };
	}

	/** `size` can change mid-run when the caller is resized; connections opened above it stay open (see `resize`). */
	get size() { return this.state.size; }
	set size(size: number) { this.state.size = size; }
	get waitMs() { return this.state.waitMs ?? Infinity; }
	set waitMs(ms: number) { this.state.waitMs = Number.isFinite(ms) ? ms : null; }
	get opened() { return this.state.sessions?.length ?? this.state.free.length; }

	/** Reuse an idle connection or borrow a new one. The caller retains it through reply delivery. */
	checkout(id: number, canOpen: boolean): 'busy' | 'refused' | 'opened' | 'reused' {
		const sessions = this.state.sessions ??= [];
		const idle = sessions.indexOf(null);
		if (idle >= 0) {
			sessions[idle] = id;
			return 'reused';
		}
		if (sessions.length >= this.size) return 'busy';
		if (!canOpen) return 'refused';
		sessions.push(id);
		this.state.peakBusy = Math.max(this.state.peakBusy, sessions.length);
		return 'opened';
	}

	/** Downsizing never evicts a borrower. Retire surplus sessions as they return. */
	trim() {
		const sessions = this.state.sessions;
		if (!sessions || sessions.length <= this.size) return;
		let write = 0, surplus = sessions.length - this.size;
		for (const id of sessions) {
			if (id === null && surplus > 0) { surplus--; continue; }
			sessions[write++] = id;
		}
		sessions.length = write;
	}

	release(id: number) {
		const sessions = this.state.sessions, slot = sessions?.indexOf(id) ?? -1;
		if (!sessions || slot < 0) return false;
		sessions[slot] = null;
		this.trim();
		return true;
	}
	/** Callers that waited and got a connection, and those that gave up, since the meters began. */
	get waited() { return this.state.waited; }
	get timeouts() { return this.state.timeouts; }

	/** Connections busy at `at`. */
	inUse(at: number) {
		let count = 0;
		if (this.state.sessions) {
			for (const id of this.state.sessions) if (id !== null) count++;
			return count;
		}
		for (const end of this.state.free) if (end > at) count++;
		return count;
	}

	/** Callers still waiting for a connection at `at`. */
	queued(at: number) {
		return this.state.queue.length - firstAfter(this.state.queue, at);
	}

	/** When a query arriving at `at` gets a connection, or null when it would wait past `waitMs`. */
	reserve(at: number): ConnectionGrant | null {
		const state = this.state, free = state.free;
		let slot = -1;
		for (let i = 0; i < free.length; i++) if (slot < 0 || free[i] < free[slot]) slot = i;
		if (slot >= 0 && free[slot] <= at) return { start: at, slot };
		if (free.length < state.size) return { start: at, slot: -1 };
		const start = free[slot], wait = start - at;
		// Compare timestamps: subtracting a late arrival can leave a
		// mathematically exact tie a few floating-point steps above the cap.
		if (missedDeadline(start, at + this.waitMs)) {
			this.recordWait(wait, true);
			return null;
		}
		this.recordWait(wait);
		this.enqueue(start, at);
		return { start, slot };
	}

	/** Counts a caller that arrived at `at` and waits until `start`. */
	private enqueue(start: number, at: number) {
		const state = this.state, queue = state.queue;
		let served = firstAfter(queue, at);
		// Callers already served sit at the front: drop them once they are half the list.
		if (served * 2 >= queue.length) {
			queue.copyWithin(0, served);
			queue.length -= served;
			served = 0;
		}
		// The first connection to free only ever frees later, so this is the last place unless the pool has grown.
		let i = queue.length;
		queue.push(start);
		for (; i > 0 && queue[i - 1] > start; i--) queue[i] = queue[i - 1];
		queue[i] = start;
		this.recordQueue(queue.length - served);
	}

	/** Meters for callers whose service duration is planned only after acquisition. */
	recordQueue(depth: number) {
		this.state.peakQueued = Math.max(this.state.peakQueued, depth);
	}

	recordWait(wait: number, timedOut = false) {
		if (timedOut) this.state.timeouts++;
		else if (wait > 0) {
			this.state.waited++;
			this.state.longestWait = Math.max(this.state.longestWait, wait);
		}
	}

	/** Holds the granted connection until `end`, opening it first when the grant asked for a new one. */
	commit(grant: ConnectionGrant, end: number) {
		const state = this.state;
		if (grant.slot < 0) state.free.push(end);
		else state.free[grant.slot] = end;
		state.peakBusy = Math.max(state.peakBusy, this.inUse(grant.start));
	}

	/**
	 * Sets the pool's size and closes the connections above it at once, the ones that free first. A query still
	 * running on a closed connection finishes, and a caller queued for one keeps its turn, but neither holds a
	 * place in the pool any longer. Setting `size` alone leaves the surplus open.
	 */
	resize(size: number) {
		const free = this.state.free;
		this.state.size = size;
		while (free.length > size) {
			let first = 0;
			for (let i = 1; i < free.length; i++) if (free[i] < free[first]) first = i;
			free[first] = free[free.length - 1];
			free.length--;
		}
	}

	/** Starts the meters again at `at`: the counts return to zero and the peaks to what is busy and queued then. */
	beginWindow(at: number) {
		const state = this.state;
		state.waited = state.timeouts = state.longestWait = 0;
		state.peakBusy = this.inUse(at);
		state.peakQueued = this.queued(at);
	}

	save(): SavedConnectionPool {
		return { ...this.state, sessions: this.state.sessions?.slice(), free: this.state.free.slice(), queue: this.state.queue.slice() };
	}

	static restore(saved: SavedConnectionPool) {
		return new ConnectionPool({ ...saved, sessions: saved.sessions?.slice(), free: saved.free.slice(), queue: saved.queue.slice() });
	}
}

/** PostgreSQL's default `max_connections`. */
export const defaultMaxConnections = 100;
/** Connections each Node.js process keeps (pg.Pool's default `max`). A platform shares its pool across all decks. */
export const appPoolSize = 10;
/**
 * How long a Node.js query waits for a free pooled connection: forever, like pg.Pool's default
 * `connectionTimeoutMillis: 0`. The request's own queue deadline still bounds it.
 */
export const appPoolWaitMs = Infinity;
/**
 * PgBouncer's server pool when nobody has tuned it (`default_pool_size = 20`). Its clients wait far longer
 * than any request deadline by default (`query_wait_timeout = 120 s`), so only the deadline bounds them.
 */
export const defaultPooler = { pool: 20, waitMs: Infinity } as const;
/**
 * Busy backends PostgreSQL serves at full speed per capacity level: roughly two per CPU core, the size
 * PgBouncer's docs suggest for a server pool. Each busy backend beyond that costs every query: one process
 * per connection competes for CPU, locks and memory.
 */
export const efficientConnectionsPerLevel = 5;
/**
 * CPU cores per database capacity level. One query runs on one core, so fewer busy connections than cores
 * leaves cores idle, and scaling up adds cores rather than making a single query faster.
 */
export const coresPerLevel = 2;
const connectionOverhead = 0.05;

/** Share of full query speed a database at `level` keeps while `active` backends run or wait on queries. */
export function connectionEfficiency(active: number, level: number) {
	return 1 / (1 + connectionOverhead * Math.max(0, active - efficientConnectionsPerLevel * level));
}

/**
 * The floors that grant their machines work by the second (the scaling drill and the city) give every query the
 * same hold on its connection, whatever the database is doing.
 */
export const flatQueryMs = 100;
/** How long a caller waits for a connection on a floor whose databases each lend from one pool of their own. */
export const defaultPoolWaitMs = 150;
