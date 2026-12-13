import { flatQueryMs, type ConnectionPool } from './connection-pool';
import { endOfService, type Incident } from './incidents';

/**
 * A machine's CPU. `free` is when it can next start work. A processor with `lanes` has that many cores: each
 * entry is when that core is next free, one task runs per core, and `free` tracks the earliest of them.
 */
export interface Processor { free: number; lanes?: number[] }
export interface WorkerBudget { remaining: number }
export interface ServiceResources {
	processor?: Processor;
	workers?: WorkerBudget;
	pool?: ConnectionPool;
}
export type ServiceSlot = { start: number; end: number; waiting: number };

/** An installed CPU queues work in order. A worker allocation admits its granted work for this
 * interval. A connection pool, when installed, lends the work a connection for a flat hold and keeps it until
 * that ends. `work` is how many ordinary requests' worth of processing this one takes, such as a large upload
 * transcoded on the spot. */
export function reserveService(resources: ServiceResources, at: number, rate: number, waitUntil: number,
	incident?: Incident | null, node = '', work = 1): ServiceSlot | 'queue' | 'pool' {
	const { processor, workers, pool } = resources;
	if (rate <= 0 || (workers && workers.remaining < 1)) return 'queue';
	const lanes = processor?.lanes?.length ? processor.lanes : undefined;
	const lane = lanes ? earliestLane(lanes) : -1;
	const ready = Math.max(at, lanes ? lanes[lane] : processor?.free ?? at);
	if (ready > waitUntil) return 'queue';
	if (workers) workers.remaining--;
	const grant = pool?.reserve(ready);
	if (grant === null) return 'pool';
	const start = grant?.start ?? ready;
	let held = 0;
	if (pool && grant) pool.commit(grant, held = start + flatQueryMs);
	// `rate` is the whole machine's; each core runs one task at its share of it.
	const duration = (lanes?.length ?? 1) * 1000 * work / rate;
	const cpuEnd = processor ? endOfService(start, duration, incident ?? null, node) : start;
	if (lanes) {
		lanes[lane] = cpuEnd;
		processor!.free = lanes[earliestLane(lanes)];
	} else if (processor) processor.free = cpuEnd;
	return { start, end: Math.max(cpuEnd, held), waiting: Math.ceil((start - at) * (lanes?.length ?? 1) / duration) };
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
