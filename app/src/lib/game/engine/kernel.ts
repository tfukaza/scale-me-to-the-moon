import type { ConnectionPool } from '../../factory/connection-pool';
import type { Connections } from '../../factory/connections';
import type { DatabaseWindow } from '../../factory/database-window';
import type { Processor } from '../../factory/machine-service';
import type { Records, StoredRecord } from '../../factory/records';
import type { BufferedWrite, Hop, RequestEquipment, RequestPath } from '../../factory/request-path';
import type { Board, Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Faults } from './faults';
import type { MediaJobs } from '../../factory/media-jobs';
import type { ViewCounts } from '../../factory/view-counts';
import type { LockReservations } from '../resources/locks';

/** A cache's copies, keyed `dataset/key`, oldest first. */
export type CacheItems = Map<string, { record: StoredRecord; dataset: string; expires: number }>;
export type CacheMeter = { hits: number; misses: number; expired: number; evicted: number; invalidated?: number };
/** Edits a write-behind cache has acknowledged and not yet written, keyed like its copies (`dataset/key`). */
export type WriteBuffer = Map<string, BufferedWrite>;
/**
 * A fetch a cache has under way for one key, and the requests for that key that wait for it instead of each asking
 * the database. Plain data, saved with the run.
 */
export interface Flight { leader: number; cache: string; waiting: { trace: Trace; hop: Hop; since: number }[] }
/** Ends the fetch `id`: everyone who waited for it looks in the cache again at `at`. */
export function landFlight(k: Pick<Kernel, 'flights' | 'schedule' | 'traffic'>, id: string, at: number) {
	const flight = k.flights.get(id);
	if (!flight) return;
	k.flights.delete(id);
	for (const { trace, hop, since } of flight.waiting) {
		k.traffic?.stay(trace, flight.cache, since, since, at);
		k.schedule(at, { kind: 'arrival', trace, hop });
	}
}
export type WriteReceipt = { dataset: string; key: number; record: StoredRecord };

/** One machine's processor and how many requests it turned away this second. Plain data, saved with the run. */
export interface ServiceState extends Processor {
	rejections?: { second: number; count: number };
	/** New connections a database refused this second. */
	refusals?: { second: number; count: number };
	/** Requests a machine with an admission limit has let in this second. */
	admitted?: { second: number; count: number };
}
/** A machine of a publishing floor: its processor, its counters and, for a cache, its copies. */
export interface MachineState extends ServiceState {
	processed: number;
	arrivals: number;
	incoming: number;
	cache: CacheItems;
	forwarded: number;
}

/**
 * What a model supplies to the stations of any floor: the installed machines and cables, the routes in force
 * and where outcomes are reported. It must be a plain object, since the kernel copies its members.
 */
export interface Floor extends RequestEquipment {
	board: Board;
	/** The routes in force at `at`, which a fault can make differ from the installed graph. */
	route(at: number): Connections;
	/** The next round-robin position at forwarding machine `id`. */
	cursor(id: string): number;
	/** Buffered edits that will never reach the database: the cache went down or lost its route. */
	lost?(cache: string, writes: readonly BufferedWrite[], at: number): void;
	/** The floor's job queues and worker slots, on a floor that runs background jobs. */
	jobs?: MediaJobs;
	/** View counting: the batches event logs hold, on floors that count views. */
	views?: ViewCounts;
	/** Every database's row locks. */
	locks: LockReservations;
	/** The fetches caches have under way, by `cache|dataset/key`, where a cache makes one fetch serve every waiting request. */
	flights: Map<string, Flight>;
	/**
	 * Splits a request in two: returns a second tray of it, a packet of its own for the same customer. The customer's
	 * outcome is the first answer either brings back, or a failure once neither can.
	 */
	split(trace: Trace): Trace;
	/**
	 * A tray reaches `place`, where a split request's trays meet. `alone` when the request was never split; `wait`
	 * when this is the first there, which the floor then holds; the waiting tray when this is the second. When no
	 * other tray is left to come it is `spent` if the customer already has an answer, and `dead` if not.
	 */
	gather(trace: Trace, at: number, place: string): 'alone' | 'wait' | 'spent' | 'dead' | Trace;
	/** A tray of a split request is about to answer the customer. False when another tray already has: this one ends here. */
	claim(trace: Trace, at: number): boolean;
	/** An id for a new tray in the floor's record. */
	trayId(): number;
	/** When machine `id` loses power between `from` and `until`, and with it the work it holds. Undefined when it keeps it. */
	lostAt(id: string, from: number, until: number): number | undefined;
}

/** A floor that serves a publication: its records, write receipts, caches and write buffers. */
export interface Host extends Floor {
	records: Records;
	receipts: Map<string, WriteReceipt>;
	sharedPublication: boolean;
	cache(id: string): CacheItems;
	cacheMeter(id: string): CacheMeter;
	advanceRecords(at: number): void;
	lookup?(trace: Trace, hit: boolean, cache: string, at: number): void;
	commit?(trace: Trace, replay: boolean): void;
	/** The write buffer of a write-behind cache. Without it, write-behind edits are refused. */
	writeBuffer?(id: string): WriteBuffer;
	invalidated?(cache: string, at: number): void;
}

/** What a station can reach: everything the model supplies, plus the request path every station sends on. */
export type Kernel<F extends Floor = Host> = F & { readonly path: RequestPath };

/** What a station reserves a machine's processor on, and the faults in force. */
export interface Service {
	readonly faults: Faults;
	machine(id: string): ServiceState;
	/** The simulated second the clock is in, for per-second counters. */
	second(): number;
	/** The latest a request that reached a machine at `at` may begin service there before the machine turns it away. */
	patience(trace: Trace, at: number): number;
	/**
	 * Requests per second `node` serves on this floor, when that is not its whole capacity: a floor may put part
	 * of a machine to other work.
	 */
	rate?(node: Machine): number;
}

/**
 * The capacity of a publishing floor: each machine's processor and the connection pools between callers and
 * databases. A host that admits requests by its own rules does not supply one.
 */
export interface Capacity extends Service {
	/** The pool a query from `caller` to database `db` borrows from. `shape` is the size and wait the caller's station gives it. */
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
