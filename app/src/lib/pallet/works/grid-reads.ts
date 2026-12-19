import { ClientAgent } from '../../game/resources/client';
import { messageHopMs } from '../../game/traffic';
import { runGrid, type Grid, type Trace } from '../../game/resources/module-grid';

interface Lookup {
	readonly at?: number;
	readonly key: string;
	readonly client: string;
	readonly expected?: string;
}

/** A previously confirmed answer belongs to the customer. A stopped path
 * has no delivery, even when the caller was expecting an empty reply. */
export function measureGrid(
	grid: Grid, width: number, sources: Parameters<typeof runGrid>[2], requests: readonly Lookup[],
	limit: { source: string; reads: number }, seed: number,
) {
	const agents = new Map<string, ClientAgent<string>>();
	let reads = 0, correct = 0;
	// An explicit arrival schedule shares queues. Without one each probe
	// starts idle, independent of the order in which tickets are inspected.
	const burst = requests.some(r => r.at !== undefined)
		? runGrid(grid, width, sources, requests.map(({ key, at = 0 }) => ({ key, at })), seed).traces
		: undefined;
	const timeline = new Set([0]);
	const receipts = requests.map(({ client, key, expected }, i) => {
		const agent = agents.get(client) ?? new ClientAgent<string>(client);
		agents.set(client, agent);
		const trace = burst?.[i] ?? runGrid(grid, width, sources, [{ at: 0, key }], seed).traces[0];
		const visit = agent.begin(trace.at);
		if (trace.stop) visit.close(trace.end);
		else visit.finish(trace.end, expected === undefined ? !!trace.empty : trace.value === expected);
		const ok = visit.snapshot(trace.end).mood === 'satisfied';
		if (ok) correct++;
		const stops = new Set([trace.at]);
		const path: { at: number; source?: string; found: boolean; match?: string }[] = [];
		for (const { index, call, arrive, start, end, blockedAt, matched } of trace.steps) {
			stops.add(arrive).add(start);
			const ready = blockedAt ?? end;
			if (blockedAt !== undefined) stops.add(blockedAt);
			if (call) {
				if (call.source === limit.source) reads++;
				stops.add(call.depart).add(call.arrive).add(call.start).add(call.end).add(call.returned).add(call.resume);
				stops.add(call.liftAt).add(call.liftAt + (ready - call.resume) / 4);
				stops.add((call.resume + ready) / 2);
				path.push({ at: call.returned, source: call.source, found: call.value !== undefined });
			} else if (matched !== undefined) {
				stops.add((start + ready) / 2);
				path.push({ at: ready, found: matched, match: grid[index]?.match });
			}
			stops.add(end);
		}
		stops.add(trace.end);
		for (const time of stops) timeline.add(time);
		return { trace, stops: [...stops].sort((a, b) => a - b), path, ok };
	});
	const stops = [...timeline].sort((a, b) => a - b);
	return { receipts, stops, end: stops[stops.length - 1], correct, reads, passed: correct === receipts.length && reads <= limit.reads };
}

/** Rewind and a live playhead see exactly the same portion of the trace. */
export function gridCursor(trace: Trace, now: number) {
	const step = trace.steps.find(s => now >= s.arrive && now < s.end);
	const call = step?.call;
	if (now >= trace.end) return { phase: 'done', step, call } as const;
	if (now < trace.at) return { phase: 'upcoming', step, call } as const;
	if (now >= trace.at + messageHopMs && now < trace.steps[0]?.arrive) return { phase: 'queued', step, call } as const;
	if (!step) return { phase: trace.steps.length && now >= trace.steps[0].arrive ? 'delivery' : 'arrival', step, call } as const;
	if (step.blockedAt !== undefined && now >= step.blockedAt) return { phase: 'blocked', step, call } as const;
	if (now < step.start) return { phase: 'cpu', step, call } as const;
	if (!call || now < call.depart) return { phase: 'local', step, call } as const;
	if (now < call.arrive) return { phase: 'send', step, call } as const;
	if (now < call.start) return { phase: 'disk', step, call } as const;
	if (now < call.end) return { phase: 'read', step, call } as const;
	if (now < call.returned) return { phase: 'return', step, call } as const;
	if (now < call.liftAt) return { phase: 'lift', step, call } as const;
	return { phase: 'resume', step, call } as const;
}
