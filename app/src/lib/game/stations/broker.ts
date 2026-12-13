import type { MediaJob } from '../../factory/media-jobs';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { startJobs } from './encoder';

/**
 * A job queue such as RabbitMQ. It takes an upload's transcode as a job, confirms it to the sender at once with
 * a receipt, and holds it until a worker slot is free. A full queue turns the job away.
 */
export class BrokerStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		const jobs = k.jobs;
		if (!jobs) return k.path.reject(t, at, node.label + ' has no workers on this floor.');
		const job: MediaJob = { id: t.id, kind: 'transcode', key: t.key, eligible: at, attempts: 0, state: 'waiting',
			sizeMB: t.sizeMB ?? 0, origin: t.start, cls: t.cls };
		if (!jobs.queue(node.id).admit(job)) return k.path.reject(t, at, node.label + ' queue is full.');
		k.path.reply(t, at);
		startJobs(k, at);
	}
}
