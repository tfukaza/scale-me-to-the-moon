import type { Kind, Offer } from './topology';
import type { CacheLookup } from './cache-policy';
import type { InstalledHop } from './connections';
/** Public reads in one simulated second. `surgeOffset` is seconds since the surge began. */
export function rate(second: number, offer: Offer, peak: boolean, surgeOffset = -1) {
	const wave = Math.sin(second * 0.73) * 3 + Math.sin(second * 1.91) * 2;
	const rush = offer.rush && surgeOffset >= 0 && surgeOffset < offer.rush.seconds ? offer.rush.multiplier : 1;
	if (peak) return Math.round(offer.peak * rush + wave);
	return Math.round(26 + Math.sin(second * 0.27) * 5 + wave);
}
/**
 * What one class of request asks of the floor. A level that serves several kinds of request at once (a watch page,
 * a video segment, an upload) lists them as profile data; the stations decide by `op` where each one goes.
 */
export type RequestOp = 'page' | 'segment' | 'upload' | 'view' | 'store' | 'count';
export interface RequestClass {
	readonly id: string;
	readonly label: string;
	readonly op: RequestOp;
	/** Requests per simulated second, from `from` (s) until `until` (s). Fractions accumulate across seconds. */
	readonly perSecond: number;
	readonly from?: number;
	readonly until?: number;
	/** Megabytes the request carries or fetches. Machines that move bytes work in proportion to it. */
	readonly sizeMB: number;
	/** Share of requests for the most popular key (key 0); the rest spread evenly over `keys`. */
	readonly hot: number;
	readonly keys: number;
	/** The reply time the customer was promised, in ms. */
	readonly promiseMs: number;
}
/** How many requests of class `c` arrive in simulated second `sec`. Fractional rates accumulate across seconds. */
export function classArrivals(c: RequestClass, sec: number) {
	const from = c.from ?? 0;
	if (sec < from || (c.until !== undefined && sec >= c.until)) return 0;
	return Math.floor((sec + 1 - from) * c.perSecond + 1e-9) - Math.floor((sec - from) * c.perSecond + 1e-9);
}
export interface Trace {
	manual?: boolean;
	/** The request class this trace belongs to, on a level that lists classes. Unset traces are publishing traffic. */
	cls?: string;
	op?: RequestOp;
	sizeMB?: number;
	/** When the customer's request began, for work carried on after its reply, such as a transcode stored later. */
	origin?: number;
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
export function traceOutcome(trace: Trace) {
	if (trace.ok && trace.expectedDataset && trace.dataset !== trace.expectedDataset) return 'Wrong dataset';
	if (trace.ok) return trace.stale ? 'Stale reply' : 'Reply received';
	if (trace.replies?.some(hop => hop.lost)) return 'Reply lost';
	if (trace.steps.some(step => step.rejected)) return 'Rejected';
	return 'Request failed';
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
