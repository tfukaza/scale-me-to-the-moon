import { missedDeadline } from './deadline';

/** The customer's requested order, independent of where each record was obtained.
 * Each position represents a requested key. Unexpected rows never fill a missing slot. */
export type Supply = 'primary' | 'secondary' | 'cache';
export interface PackingSlip {
	readonly bays: readonly { id: number; via: Supply | 'missing' }[];
	readonly extras: readonly number[];
	readonly complete: boolean;
	readonly late: boolean;
	/** Only measured overruns have a duration. A job still open at close can also be marked late. */
	readonly lateByMs?: number;
	readonly matched: number;
}
export function packPage(
	requested: readonly number[],
	received: readonly number[],
	origin: (id: number) => Supply,
	latency: number,
	deadline: number,
): PackingSlip {
	const remaining = new Map<number, number>();
	for (const id of received) remaining.set(id, (remaining.get(id) ?? 0) + 1);
	let matched = 0;
	const bays = requested.map((id) => {
		const n = remaining.get(id) ?? 0;
		if (!n) return { id, via: 'missing' as const };
		remaining.set(id, n - 1);
		matched++;
		return { id, via: origin(id) };
	});
	const extras: number[] = [];
	for (const [id, n] of remaining) for (let i = 0; i < n; i++) extras.push(id);
	const late = missedDeadline(latency, deadline);
	return {
		bays,
		extras,
		matched,
		complete: requested.length === received.length && requested.every((v, i) => v === received[i]),
		late,
		lateByMs: late ? latency - deadline : undefined,
	};
}
