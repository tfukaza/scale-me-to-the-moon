import { reserveConnection, type DatabasePool } from './database-pool';
import { endOfService, type Incident } from './incidents';

export interface Processor { free: number }
export interface WorkerBudget { remaining: number }
export interface ServiceResources {
	processor?: Processor;
	workers?: WorkerBudget;
	pool?: DatabasePool;
}
export type ServiceSlot = { start: number; end: number; waiting: number };

/** An installed CPU queues work in order. A worker allocation admits its granted work for this
 * interval. A database connection, when installed, stays occupied until the query finishes. */
export function reserveService(resources: ServiceResources, at: number, rate: number, waitUntil: number,
	level: number, incident?: Incident | null, node = ''): ServiceSlot | 'queue' | 'pool' {
	const { processor, workers, pool } = resources;
	if (rate <= 0 || (workers && workers.remaining < 1)) return 'queue';
	const ready = Math.max(at, processor?.free ?? at);
	if (ready > waitUntil) return 'queue';
	if (workers) workers.remaining--;
	const lease = pool && reserveConnection(pool, level, ready);
	if (lease === null) return 'pool';
	const start = lease?.start ?? ready;
	const duration = 1000 / rate;
	const cpuEnd = processor ? endOfService(start, duration, incident ?? null, node) : start;
	if (processor) processor.free = cpuEnd;
	return { start, end: Math.max(cpuEnd, lease?.end ?? 0), waiting: Math.ceil((start - at) / duration) };
}
