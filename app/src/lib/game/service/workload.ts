import type { Kind } from './topology';
import type { InstalledHop } from './connections';
import type { Row, Value } from '../resources/rows';
import type { Statement } from '../resources/statement';
/**
 * What one class of request asks of the floor. A level that serves several kinds of request at once (a watch page,
 * a video segment, an upload) lists them as profile data; the stations decide by `op` where each one goes.
 */
export type RequestOp = 'page' | 'segment' | 'upload' | 'view' | 'store' | 'count' | 'render' | 'post';
export interface RequestClass {
	readonly id: string;
	readonly label: string;
	readonly op: RequestOp;
	/** Requests per simulated second, from `from` (s) until `until` (s). Fractions accumulate across seconds. */
	readonly perSecond: number;
	readonly from?: number;
	readonly until?: number;
	/** Extra arrivals on top of `perSecond`, each at its own rate from `from` (s) until `until` (s): a rush of the same requests. */
	readonly rushes?: readonly { readonly perSecond: number; readonly from: number; readonly until: number }[];
	/** Megabytes the request carries or fetches. Machines that move bytes work in proportion to it. */
	readonly sizeMB: number;
	/** Share of requests for the most popular key (key 0); the rest spread evenly over `keys`. */
	readonly hot: number;
	readonly keys: number;
	/** The reply time the customer was promised, in ms. */
	readonly promiseMs: number;
	/**
	 * Rows the page lists, when more than one: a feed, a search result. A Query fetches one row unless it is set to fetch
	 * the whole page; the database then reads every row, and a Pack makes the rows one page to send.
	 */
	readonly rows?: number;
	/**
	 * Stores whose records the page combines, when more than one: a profile beside its feed. Each store needs a Call
	 * of its own. One after the other they add up; a Splitter and a Merge fetch them side by side.
	 */
	readonly sources?: number;
	/** For a job a worker runs, such as a render: how long it keeps one worker slot, in ms. Unset, a transcode's time follows its size. */
	readonly workMs?: number;
	/** Whether the sender waits for the job to finish before its reply, instead of taking a receipt once it is queued. */
	readonly waits?: boolean;
	/** The queue lane the job belongs to. A queue set to one lane takes only that lane's jobs; an unset queue takes all. */
	readonly lane?: string;
	/**
	 * For a `post`: how many readers' feeds get a copy of it. With a job queue cabled, the app queues one job a copy
	 * and answers at once; without, the request writes every copy itself before it answers.
	 */
	readonly fanOut?: number;
	/** The request saves its record instead of reading it: an edit, an order, a post. It goes to the database that writes. */
	readonly write?: boolean;
	/** For a write: how long its transaction holds the record's row lock, in ms. Writes of one key wait their turn for it. */
	readonly lockMs?: number;
	/**
	 * The column the request finds its rows by, when that is not the key: orders by customer, posts by tag. A database
	 * with no index on it reads the whole table (`keys` rows) to answer; every index a database keeps costs each write.
	 */
	readonly column?: string;
	/**
	 * The endpoint the request names, such as `GET /orders/:id`. It is a label a Router's rules can test; what
	 * the request asks for is still said by the fields above.
	 */
	readonly endpoint?: string;
	/** The table the request is about, on a floor that declares its tables. A save carries a row of it. */
	readonly table?: string;
	/** Fields the customer sends independently of the destination schema. */
	readonly writeFields?: readonly string[];
	/** Filter inputs for a prepared lookup or list, independent of the tray's write payload. */
	readonly queryValues?: Row;
	/** Keys the customer expects from a list request, in order. */
	readonly expectedKeys?: readonly number[];
	/** Whether the list promise includes the seeded values as well as the keys. */
	readonly expectedSeedValues?: boolean;
}
/** How many requests of class `c` arrive in simulated second `sec`. Fractional rates accumulate across seconds. */
export function classArrivals(c: Pick<RequestClass, 'from' | 'until' | 'perSecond' | 'rushes'>, sec: number) {
	let count = windowArrivals(c.perSecond, c.from ?? 0, c.until, sec);
	if (c.rushes) for (const rush of c.rushes) count += windowArrivals(rush.perSecond, rush.from, rush.until, sec);
	return count;
}

function windowArrivals(perSecond: number, from: number, until: number | undefined, sec: number) {
	const span = windowSpan(from, until, sec);
	if (!span) return 0;
	return Math.floor((span[1] - from) * perSecond + 1e-9) - Math.floor((span[0] - from) * perSecond + 1e-9);
}
/** The part of second `sec` that a window from `from` (s) until `until` (s) covers, or undefined when it misses it. */
export function windowSpan(from: number, until: number | undefined, sec: number): [number, number] | undefined {
	const a = Math.max(sec, from), b = Math.min(sec + 1, until ?? Infinity);
	return b > a ? [a, b] : undefined;
}
/** How many of class `c`'s arrivals in second `sec` come from rushes that cover only part of it, each with the part it covers. */
export function partialRushes(c: Pick<RequestClass, 'rushes'>, sec: number) {
	const parts: { count: number; span: [number, number] }[] = [];
	for (const rush of c.rushes ?? []) {
		const span = windowSpan(rush.from, rush.until, sec);
		if (!span || (span[0] === sec && span[1] === sec + 1)) continue;
		const count = windowArrivals(rush.perSecond, rush.from, rush.until, sec);
		if (count) parts.push({ count, span });
	}
	return parts;
}

export interface Trace {
	/** Borrowed until the database leg returns to its caller. */
	lease?: InstalledHop;
	/** The request class this trace belongs to. Unset on a request the engine makes itself, such as the read after a save. */
	cls?: string;
	op?: RequestOp;
	sizeMB?: number;
	/** A job's queue lane, slot time in ms, and whether its sender waits for it to finish. See `RequestClass`. */
	lane?: string;
	workMs?: number;
	waits?: boolean;
	/** When the customer's request began, for work carried on after its reply, such as a transcode stored later. */
	origin?: number;
	/** Physical admission and final reply (or failure). ms is rounded for display. */
	enqueuedAt?: number;
	finishedAt?: number;
	/** Views a batch carries from an event log to the store that counts them. */
	batch?: number;
	/** Small requests' worth of processing the request costs where it is served, when it is not one. */
	work?: number;
	failure?: string;
	/** The endpoint the request names. See `RequestClass.endpoint`. */
	endpoint?: string;
	/** The customer who sent it, on a floor with a population, and the table it is about. */
	user?: number;
	table?: string;
	/** The row a save carries. */
	body?: Row;
	/** The statement of the Call the request is at, while a store answers it. Unset, the store does what the request asks. */
	statement?: Statement;
	/** The row the answer carries. */
	result?: Row;
	/** Why its customer cannot accept the reply, when it arrived and is not what they asked for. */
	wrong?: string;
	/** The machine that sent a request the floor makes for itself (a trigger, a cron). Unset on a customer's request. */
	source?: string;
	/** For a save a trigger sent, how many triggered saves led to it. */
	depth?: number;
	/** A snapshot: every row of a table, to apply where it arrives. */
	snapshot?: Record<number, import('./records').StoredRecord>;
	id: number;
	kind: 'read' | 'edit' | 'author';
	key: number;
	start: number;
	steps: { name: string; node?: string; kind?: Kind; wait: number; rejected?: boolean; operation?: string }[];
	/** How long a write holds its row lock, the column a read finds its rows by, and the rows of the table it is in. See `RequestClass`. */
	lockMs?: number;
	column?: string;
	tableRows?: number;
	/** Feeds a post is copied to. See `RequestClass.fanOut`. */
	fanOut?: number;
	/**
	 * How the last thing asked of a store went: `ok`, or why it failed. `miss`: the store holds no such key. `busy`: it
	 * was too busy to take the request. `timeout`: it waited too long. `down`: it has no power. `refused`: it would
	 * not do what was asked. A platform's Router reads it as the request's `result`.
	 */
	outcome?: Outcome;
	/** Why the first Query that failed on the current platform failed, kept when the tray rides on from its failed lift. */
	setback?: string;
	/** The store that answered holds one shard of its table. */
	shard?: boolean;
	/** Rows the customer's page lists, when more than one. See `RequestClass.rows`. */
	rows?: number;
	/** Whether the read now on its way asks its store for every row of the page. */
	list?: boolean;
	/** Rows the answer the request carries holds. */
	got?: number;
	/** Ordered payload of a native multi-record result. */
	results?: readonly Row[];
	recordDeleted?: true;
	queryValues?: Row;
	expectedKeys?: readonly number[];
	expectedSeedValues?: boolean;
	/** Stores whose records the customer's page combines, when more than one. See `RequestClass.sources`. */
	sources?: number;
	/** The datasets that have answered this request. */
	from?: string[];
	/** Set on every tray of a request a Splitter forked: the id the request arrived with. */
	root?: number;
	/** The request's walk across a server platform's modules, while it is on one. */
	walk?: import('../stations/modules').ModuleWalk;
	path?: InstalledHop[];
	/** Delivered and lost return hops in simulation order, including intermediate cache misses. */
	replies?: { from: string; to: string; at: number; lost?: boolean }[];
	dataset?: string;
	expectedDataset?: string;
	acknowledgedVersions?: Readonly<Record<string, number>>;
	stale?: boolean;
	committed?: boolean;
	status?: number;
	version: number;
	expected: number;
	ms: number;
	ok: boolean;
}
/**
 * Whether the request is saving at the store it is on its way to. A Call with a statement decides by its verb; one
 * without does what the request asks.
 */
/** What became of a request's last query: see `Trace.outcome`. */
export const outcomes = ['ok', 'miss', 'busy', 'timeout', 'down', 'refused'] as const;
export type Outcome = typeof outcomes[number];

export const saving = (t: Pick<Trace, 'statement' | 'kind'>) => t.statement ? t.statement.verb !== 'select' : t.kind === 'edit';
/** The fields of a request a Router's rules can test, by name. */
export const requestFieldNames: readonly string[] = ['endpoint', 'verb', 'key', 'customer', 'loaded', 'result'];
/**
 * The value request `t` gives for `field`: the endpoint it names, the verb of the statement it carries (or a plain
 * save or read), its row's key, the customer it is for, whether it carries a row, how its last query went (`outcome`),
 * or a value of that row.
 */
export function requestField(t: Trace, field: string): Value | undefined {
	switch (field) {
		case 'endpoint': return t.endpoint;
		case 'verb': return t.statement?.verb ?? (saving(t) ? 'insert' : 'select');
		case 'key': return t.key;
		case 'customer': return t.user;
		case 'loaded': return t.body !== undefined;
		case 'result': return t.outcome;
	}
	return t.body?.[field];
}
export function recordReply(t: Trace, from: string, to: string, at: number, lost = false) {
	(t.replies ??= []).push({ from, to, at, lost });
	if (lost) t.failure = 'Reply lost from ' + from + ' to ' + to +
		(t.committed ? ' after commit. Outcome unknown to caller.' : '.');
}
