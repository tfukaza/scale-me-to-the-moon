import type { Kind, Offer } from './topology';
import type { CacheLookup } from './cache-policy';
import type { InstalledHop } from './connections';
export const editOffsets: readonly number[] = [5, 20];
export const editDelayMs = 40;
const openingRush = [0];

function rushOffsets(offer: Offer) {
	return offer.rush ? offer.rush.offsets ?? openingRush : [];
}

/** Public reads in one simulated second. `surgeOffset` is seconds since the surge began. */
export function rate(second: number, offer: Offer, peak: boolean, surgeOffset = -1) {
	const wave = Math.sin(second * 0.73) * 3 + Math.sin(second * 1.91) * 2;
	let rush = 1;
	if (offer.rush && surgeOffset >= 0) {
		for (const start of rushOffsets(offer)) {
			if (surgeOffset >= start && surgeOffset < start + offer.rush.seconds) {
				rush = offer.rush.multiplier;
				break;
			}
		}
	}
	if (peak) return Math.round(offer.peak * rush + wave);
	return Math.round(26 + Math.sin(second * 0.27) * 5 + wave);
}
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
	 * Rows the page lists, when more than one: a feed, a search result. A Call fetches one row unless a Query Builder
	 * before it asks for them all; the database then reads every row, and a Pack makes the rows one page to send.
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
	/** For a job: the simulated second by which it must be finished and stored. */
	readonly dueBy?: number;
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
}
/** How many requests of class `c` arrive in simulated second `sec`. Fractional rates accumulate across seconds. */
export function classArrivals(c: Pick<RequestClass, 'from' | 'until' | 'perSecond' | 'rushes'>, sec: number) {
	let count = windowArrivals(c.perSecond, c.from ?? 0, c.until, sec);
	if (c.rushes) for (const rush of c.rushes) count += windowArrivals(rush.perSecond, rush.from, rush.until, sec);
	return count;
}

/** Jitter each visitor within its own interval so the count and order stay stable. */
export function arrivalOffsetMs(index: number, count: number, draw: number) {
	const spacing = 1000 / count;
	const jitter = Math.min(50, spacing * 0.45);
	return (index + 0.5) * spacing + (2 * draw - 1) * jitter;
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
	manual?: boolean;
	/** The request class this trace belongs to, on a level that lists classes. Unset traces are publishing traffic. */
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
	catalog?: boolean;
	ingressId?: string;
	probeAt?: number;
	audienceAt?: number;
	failure?: string;
	headline?: string;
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
	/** The cache fetch this request leads, which others wait on. See `Flight`. */
	flight?: string;
	/** The store that answered holds one shard of its table. */
	shard?: boolean;
	/** Rows the customer's page lists, when more than one. See `RequestClass.rows`. */
	rows?: number;
	/** Whether the read now on its way asks its store for every row of the page. */
	list?: boolean;
	/** Rows the answer the request carries holds. */
	got?: number;
	/** Stores whose records the customer's page combines, when more than one. See `RequestClass.sources`. */
	sources?: number;
	/** The datasets that have answered this request. */
	from?: string[];
	/** Set on every tray of a request a Splitter forked: the id the request arrived with. */
	root?: number;
	/** The request's walk across a server platform's modules, while it is on one. */
	walk?: import('../game/stations/modules').ModuleWalk;
	path?: InstalledHop[];
	/** Delivered and lost return hops in simulation order, including intermediate cache misses. */
	replies?: { from: string; to: string; at: number; lost?: boolean }[];
	dataset?: string;
	expectedDataset?: string;
	acknowledgedVersions?: Readonly<Record<string, number>>;
	stale?: boolean;
	cacheLookup?: CacheLookup;
	idempotencyKey?: string;
	committed?: boolean;
	status?: number;
	version: number;
	expected: number;
	ms: number;
	ok: boolean;
}
/** The station to inspect for a failed request or a slow successful one.
 * Rejections carry the wait the station predicted, never time spent there.
 * A return can fail upstream of the final successful operation. */
export function serviceFocus(trace: Trace) {
	if (!trace.ok) {
		const rejection = trace.steps.find(step => step.rejected);
		if (rejection) return rejection;
		const lost = trace.replies?.find(hop => hop.lost);
		if (lost) return trace.steps.findLast(step => step.name === lost.from);
		return trace.steps.at(-1);
	}
	let longest: Trace['steps'][number] | undefined;
	for (const step of trace.steps) {
		if (!step.rejected && step.wait > (longest?.wait ?? 0)) longest = step;
	}
	return longest;
}

export function recordReply(t: Trace, from: string, to: string, at: number, lost = false) {
	(t.replies ??= []).push({ from, to, at, lost });
	if (lost) t.failure = 'Reply lost from ' + from + ' to ' + to +
		(t.committed ? ' after commit. Outcome unknown to caller.' : '.');
}
export interface Entry {
	time: number;
	tag: string;
	text: string;
	trace?: Trace;
}
