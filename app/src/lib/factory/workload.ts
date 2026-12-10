import type { Kind, Offer } from './topology';
import type { CacheLookup } from './cache-policy';
import type { InstalledHop } from './connections';
export function rate(second: number, offer: Offer, peak: boolean) {
	const wave = Math.sin(second * 0.73) * 3 + Math.sin(second * 1.91) * 2;
	if (peak) return Math.round(offer.peak + wave);
	return Math.round(26 + Math.sin(second * 0.27) * 5 + wave);
}
export interface Trace {
	manual?: boolean;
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
