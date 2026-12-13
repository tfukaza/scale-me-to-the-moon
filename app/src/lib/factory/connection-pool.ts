import type { DatabaseActivity } from './database-window';

export interface SavedConnectionPool {
	size: number;
	/** null stands for an unbounded wait, which JSON cannot hold. */
	waitMs: number | null;
	free: number[];
	peakBusy: number;
	waited: number;
	timeouts: number;
	longestWait: number;
}

/** A database's or PgBouncer's connections right now, for inspectors and the floor. */
export interface ConnectionReading {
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
	database?: { cores: number; efficient: number; activity: DatabaseActivity;
		/** True for the reading kept after a run: the worst of each figure across the surge, with asked and answered from its busiest second. */
		peak?: boolean };
}

/**
 * A borrowed connection: `slot` is the open connection to reuse, or -1 when the caller must open a new one
 * (and the database must accept it) before the query can start.
 */
export interface ConnectionGrant {
	readonly start: number;
	readonly slot: number;
}

/**
 * A caller-side database connection pool, like pg.Pool in a Node.js process or PgBouncer's server pool.
 * Connections open lazily, up to `size`, and stay open once opened, so the database keeps counting them
 * even when idle. A query borrows one for its whole time at the database. When every open connection is
 * busy and the pool is full, callers wait for the first one to free, up to `waitMs`.
 */
export class ConnectionPool {
	/** When each open connection is next free. Its length is the number of open connections. */
	private readonly free: number[] = [];
	peakBusy = 0;
	waited = 0;
	timeouts = 0;
	longestWait = 0;

	/** `size` can change mid-run when the caller is resized; connections opened above it stay open. */
	constructor(public size: number, public waitMs: number) {}

	get opened() { return this.free.length; }

	/** Connections busy at `at`. */
	inUse(at: number) {
		let count = 0;
		for (const end of this.free) if (end > at) count++;
		return count;
	}

	/** When a query arriving at `at` gets a connection, or null when it would wait past `waitMs`. */
	reserve(at: number): ConnectionGrant | null {
		let slot = -1;
		for (let i = 0; i < this.free.length; i++) if (slot < 0 || this.free[i] < this.free[slot]) slot = i;
		if (slot >= 0 && this.free[slot] <= at) return { start: at, slot };
		if (this.free.length < this.size) return { start: at, slot: -1 };
		const wait = this.free[slot] - at;
		if (wait > this.waitMs) {
			this.timeouts++;
			return null;
		}
		this.waited++;
		this.longestWait = Math.max(this.longestWait, wait);
		return { start: this.free[slot], slot };
	}

	/** Holds the granted connection until `end`, opening it first when the grant asked for a new one. */
	commit(grant: ConnectionGrant, end: number) {
		if (grant.slot < 0) this.free.push(end);
		else this.free[grant.slot] = end;
		this.peakBusy = Math.max(this.peakBusy, this.inUse(grant.start));
	}

	save(): SavedConnectionPool {
		return { size: this.size, waitMs: Number.isFinite(this.waitMs) ? this.waitMs : null, free: this.free.slice(), peakBusy: this.peakBusy,
			waited: this.waited, timeouts: this.timeouts, longestWait: this.longestWait };
	}

	static restore(saved: SavedConnectionPool) {
		const pool = new ConnectionPool(saved.size, saved.waitMs ?? Infinity);
		pool.free.push(...saved.free);
		pool.peakBusy = saved.peakBusy;
		pool.waited = saved.waited;
		pool.timeouts = saved.timeouts;
		pool.longestWait = saved.longestWait;
		return pool;
	}
}

/** A saved map of database readings, keyed by machine id, as the workshop stores the last Measure's peaks. */
export function isConnectionReadings(value: unknown): value is Record<string, ConnectionReading> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	return Object.values(value).every((reading: unknown) => !!reading && typeof reading === 'object'
		&& 'busy' in reading && typeof reading.busy === 'number'
		&& 'database' in reading && !!reading.database && typeof reading.database === 'object'
		&& 'activity' in reading.database && !!reading.database.activity);
}

/** PostgreSQL's default `max_connections`. */
export const defaultMaxConnections = 100;
/** Connections each Node.js process keeps (pg.Pool's default `max`). A machine level is one more process. */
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
export const connectionOverhead = 0.05;

/** Share of full query speed a database at `level` keeps while `active` backends run or wait on queries. */
export function connectionEfficiency(active: number, level: number) {
	return 1 / (1 + connectionOverhead * Math.max(0, active - efficientConnectionsPerLevel * level));
}
