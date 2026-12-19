import type { AssemblyAttempt, AssemblyVisit } from './assembly-orders';
import type { Receipt } from './types';

/** Pod creation and unrelated traffic can renumber the engine packets.
 * The admission number stays on the order, even across simultaneous
 * requests by one customer. Compare the submitted parts, never the reply. */
export function sameSubmission(v: AssemblyVisit, other: AssemblyVisit) {
	const a = v.request, b = other.request;
	return v.key === other.key && v.queued.at === other.queued.at && v.product === other.product &&
		v.customer?.id === other.customer?.id && a.address === b.address && a.operation === b.operation &&
		a.object === b.object && a.order.actual.length === b.order.actual.length &&
		a.order.actual.every((part, i) => {
			const next = b.order.actual[i];
			return part.key === next.key && part.part === next.part && part.revision === next.revision &&
				part.cargo === next.cargo;
		});
}

/** Partition elapsed time, including discarded work. A cut can occur
 * before landing, and an order may still be in the broker at close. */
export function jobTime(order: AssemblyVisit, time: number) {
	const stop = Math.min(time, order.outcome.at);
	let wire = 0, work = 0;
	for (const a of order.attempts) {
		if (a.assigned >= stop) break;
		const until = Math.min(stop, a.retry ?? a.end);
		wire += Math.min(until, a.start) - a.assigned;
		work += Math.max(0, until - a.start);
	}
	const wait = Math.max(0, stop - order.queued.at - wire - work);
	return { wait, wire, work };
}

/** Find only direct handoffs on the same live worker. A similar finish
 * on another Pod, a restart or a scheduled end is not a release. */
export function handoffs(orders: readonly AssemblyVisit[]) {
	const released = new Map<number, Map<number, AssemblyVisit>>();
	for (const order of orders) {
		const last = order.attempts.at(-1);
		if (!last || last.retry !== undefined || order.outcome.stage !== 'Result' || last.end !== order.outcome.at) continue;
		let times = released.get(last.pod);
		if (!times) released.set(last.pod, times = new Map());
		times.set(last.end, order);
	}
	const matches = new Map<AssemblyAttempt, AssemblyVisit>();
	for (const order of orders) {
		for (const a of order.attempts) {
			if (a.assigned <= a.queued.at) continue;
			const prior = released.get(a.pod)?.get(a.assigned);
			if (prior) matches.set(a, prior);
		}
	}
	return matches;
}

/** Each return to the broker belongs to one attempt. A reused business
 * key or a later Pod in the same socket does not imply a retry. */
export function interruptions(orders: readonly AssemblyVisit[], { fitted, duration }: Receipt) {
	return orders.flatMap(order => order.attempts.flatMap((work, i) => {
		const at = work.retry;
		if (at === undefined || at <= work.start || at >= work.end) return [];
		const next = order.attempts[i + 1];
		const placements = fitted?.[work.pad]?.host?.placements;
		const retry = next && next.start <= duration && (next.retry === undefined || next.retry > next.start)
			? next.start : undefined;
		const limit = next?.start ?? duration;
		// Host power and Pod placement are distinct. A replacement can
		// start elsewhere, or the host can recover with no Pod at all.
		const boot = placements?.find(p => p.at >= at && p.at < limit && p.phase === 'starting')?.at;
		const pod = next && next.pad === work.pad ? placements?.find(p =>
			p.at >= at && p.at < limit && p.pods.some(n => n.slot === next.slot && !n.ready))?.at : undefined;
		const before = Math.max(work.start, at - 1);
		return [{ order, at, short: work.end - at, discarded: at - work.start, before, boot, pod, retry,
			retryWork: next && next.end - next.start }];
	})).sort((a, b) => a.at - b.at);
}
