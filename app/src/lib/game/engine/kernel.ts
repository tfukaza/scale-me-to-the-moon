import type { ConnectionPool } from '../service/connection-pool';
import type { Connections } from '../service/connections';
import type { DatabaseWindow } from '../service/database-window';
import type { Processor } from '../service/machine-service';
import type { Records, StoredRecord } from '../service/records';
import type { BufferedWrite, Hop, RequestEquipment, RequestPath } from '../service/request-path';
import type { Board, Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Faults } from './faults';
import type { MediaJobs } from '../service/media-jobs';
import type { ViewCounts } from '../service/view-counts';
import type { LockReservations } from '../resources/locks';

/** A cache's copies, keyed `dataset/key`, oldest first. */
export type CacheItems = Map<string, { record: StoredRecord; dataset: string; expires: number }>;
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

/** One machine's processor and how many connections it refused this second. Plain data, saved with the run. */
export interface ServiceState extends Processor {
	/** New connections a database refused this second. */
	refusals?: { second: number; count: number };
}
/** A machine of a publishing floor: its processor, its counters and, for a cache, its copies. */
export interface MachineState extends ServiceState {
	cache: CacheItems;
	forwarded: number;
	/** For a trigger, the cable each target was last sent a snapshot over, by target id. */
	synced?: Record<string, string>;
	/** For a cron, how many times it has sent its request; for a trigger, how many requests its events have sent. */
	runs?: number;
	/** For a trigger, what it last saw of each building it listens to: 1 when up, plus 2 when busy. */
	seen?: Record<string, number>;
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
	/** What machine `id` remembers between events: plain data saved with the run. */
	memory(id: string): MachineState;
	/** Requests waiting at machine `id` for its processor right now. */
	queued(id: string): number;
}

/** A floor that serves a publication: its records, caches and write buffers. */
export interface Host extends Floor {
	records: Records;
	cache(id: string): CacheItems;
	lookup?(trace: Trace, hit: boolean, cache: string, at: number): void;
	/** The write buffer of a write-behind cache. Without it, write-behind edits are refused. */
	writeBuffer?(id: string): WriteBuffer;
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
}
