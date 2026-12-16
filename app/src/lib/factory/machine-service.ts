import { endOfService, type Incident } from './incidents';

/**
 * A machine's CPU. `free` is when it can next start work. A processor with `lanes` has that many cores: each
 * entry is when that core is next free, one task runs per core, and `free` tracks the earliest of them.
 */
export interface Processor {
	free: number;
	lanes?: number[];
	/** A bounded host retains one place until its last CPU step ends. */
	held?: number[];
}
export type ServiceSlot = { start: number; end: number; waiting: number; lane?: number };

/**
 * Reserves `processor` for one task arriving at `at`, in arrival order, on a machine that serves `rate` tasks
 * per second. The task is turned away with 'queue' when it could not start by `waitUntil`. `work` is how many
 * ordinary requests' worth of processing this one takes, such as a large upload transcoded on the spot.
 */
export function reserveService(processor: Processor, at: number, rate: number, waitUntil: number,
	incident?: Incident | null, node = '', work = 1, limit?: number): ServiceSlot | 'queue' {
	if (rate <= 0) return 'queue';
	// A time limit alone cannot bound a burst of short tasks. Count actual
	// admitted jobs, including those still waiting. A completion exactly at
	// arrival releases its place before the next admission, even on a tie.
	if (limit !== undefined) {
		const held = processor.held ??= [];
		let kept = 0;
		for (let i = 0; i < held.length; i++) if (held[i] > at) held[kept++] = held[i];
		held.length = kept;
		if (kept >= limit) return 'queue';
	}
	const lanes = processor.lanes?.length ? processor.lanes : undefined;
	const lane = lanes ? earliestLane(lanes) : -1;
	const start = Math.max(at, lanes ? lanes[lane] : processor.free);
	if (start > waitUntil) return 'queue';
	// `rate` is the whole machine's; each core runs one task at its share of it.
	const duration = (lanes?.length ?? 1) * 1000 * work / rate;
	if (!Number.isFinite(start + duration) || start + duration <= start)
		throw new RangeError('A processor needs positive, finite service time.');
	const end = endOfService(start, duration, incident ?? null, node);
	if (limit !== undefined) processor.held!.push(end);
	if (lanes) {
		lanes[lane] = end;
		processor.free = lanes[earliestLane(lanes)];
	} else processor.free = end;
	return { start, end, waiting: Math.ceil((start - at) * (lanes?.length ?? 1) / duration), lane: lanes ? lane : 0 };
}

function earliestLane(lanes: readonly number[]) {
	let best = 0;
	for (let i = 1; i < lanes.length; i++) if (lanes[i] < lanes[best]) best = i;
	return best;
}

/** Sets a processor's core count, keeping each remaining core's queue. New cores start idle. */
export function setLanes(processor: Processor, cores: number, now: number) {
	const lanes = processor.lanes ??= [];
	while (lanes.length < cores) lanes.push(Math.min(now, processor.free));
	lanes.length = cores;
	processor.free = lanes[earliestLane(lanes)];
}

/** Work queued on a processor at `now`, in tasks, for a machine serving `rate` tasks per second. */
export function queuedTasks(processor: Processor | undefined, rate: number, now: number) {
	if (!processor) return 0;
	if (!processor.lanes?.length) return Math.max(0, Math.ceil((processor.free - now) * rate / 1000) - 1);
	let backlog = 0;
	for (const end of processor.lanes) backlog += Math.max(0, end - now);
	return Math.max(0, Math.ceil(backlog * rate / processor.lanes.length / 1000) - busyLanes(processor, now));
}

/** Cores busy at `now`. */
export function busyLanes(processor: Processor | undefined, now: number) {
	let busy = 0;
	for (const end of processor?.lanes ?? []) if (end > now) busy++;
	return busy;
}
