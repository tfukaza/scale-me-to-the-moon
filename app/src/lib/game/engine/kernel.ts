import type { ConnectionPool } from '../../factory/connection-pool';
import type { Connections } from '../../factory/connections';
import type { DatabaseWindow } from '../../factory/database-window';
import type { Processor } from '../../factory/machine-service';
import type { Records, StoredRecord } from '../../factory/records';
import type { BufferedWrite, RequestEquipment, RequestPath } from '../../factory/request-path';
import type { Board, Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Faults } from './faults';

/** A cache's copies, keyed `dataset/key`, oldest first. */
export type CacheItems = Map<string, { record: StoredRecord; dataset: string; expires: number }>;
export type CacheMeter = { hits: number; misses: number; expired: number; evicted: number; invalidated?: number };
/** Edits a write-behind cache has acknowledged and not yet written, keyed like its copies (`dataset/key`). */
export type WriteBuffer = Map<string, BufferedWrite>;
export type WriteReceipt = { dataset: string; key: number; record: StoredRecord };

/** One machine's processor and counters. Plain data, so it saves and restores with the world. */
export interface MachineState extends Processor {
	processed: number;
	arrivals: number;
	incoming: number;
	rejections?: { second: number; count: number };
	refusals?: { second: number; count: number };
	cache: CacheItems;
	forwarded: number;
}

/**
 * What the engine's host supplies to the stations: the installed floor, its records, each machine's stored
 * state and where outcomes are reported. It must be a plain object, since the kernel copies its members.
 */
export interface Host extends RequestEquipment {
	board: Board;
	records: Records;
	receipts: Map<string, WriteReceipt>;
	sharedPublication: boolean;
	/** The routes in force at `at`, which a fault can make differ from the installed graph. */
	route(at: number): Connections;
	/** The next round-robin position at forwarding machine `id`. */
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

/** What a station can reach: everything the host supplies, plus the request path every station sends on. */
export interface Kernel extends Host {
	readonly path: RequestPath;
}

/**
 * The capacity a station reserves service on: each machine's processor, the connection pools between callers
 * and databases, and the faults in force. A host that admits requests by its own rules does not supply one.
 */
export interface Capacity {
	readonly faults: Faults;
	machine(id: string): MachineState;
	/** The simulated second the clock is in, for per-second counters. */
	second(): number;
	/** The latest a request may begin service before the machine turns it away. */
	patience(trace: Trace): number;
	/** The pool machine `caller` keeps to database `db`, at the size and wait its station gives. */
	pool(caller: string, db: string, shape: { readonly pool: number; readonly waitMs: number }): ConnectionPool;
	/** Backends of `db` running or queued for a query at `at`, across every pool that reaches it. */
	activeConnections(db: string, at: number): number;
	/** Connections `db` holds open. */
	opened(db: string): number;
	/** `db` accepts one more connection. */
	open(db: string): void;
	window(db: string): DatabaseWindow;
	/** `db` or a pool in front of it turned a query away. */
	refused(trace: Trace, reason: 'connectionRefusals' | 'poolTimeouts'): void;
	/** A query took a pooled connection to `db`. */
	pooled(trace: Trace, db: string): void;
}
