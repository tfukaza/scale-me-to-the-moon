import { copyMs, type MediaJob } from '../../factory/media-jobs';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { startJobs } from './encoder';

/**
 * A job queue such as RabbitMQ. It takes an upload's transcode or a render as a job and holds it until a worker
 * slot is free. The sender gets a receipt at once, unless its job's class waits for the result. A full queue turns
 * the job away.
 */
export class BrokerStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		const jobs = k.jobs;
		if (!jobs) return k.path.reject(t, at, node.label + ' has no workers on this floor.');
		if (t.op === 'post') {
			// One job for each feed the post is copied to. The queue takes as many as it has room for.
			const queue = jobs.queue(node.id);
			for (let copy = 0; copy < (t.fanOut ?? 1); copy++)
				if (!queue.admit({ id: jobs.allocate(), kind: 'copy', key: t.key, eligible: at, attempts: 0, state: 'waiting', sizeMB: 0,
					origin: t.start, workMs: t.workMs ?? copyMs }))
					return k.path.reject(t, at, node.label + ' queue is full: ' + copy + ' of ' + t.fanOut + ' feed copies were queued.');
			t.enqueuedAt = at;
			k.path.reply(t, at);
			return startJobs(k, at);
		}
		const job: MediaJob = { id: t.id, kind: t.op === 'render' ? 'render' : 'transcode', key: t.key, eligible: at, attempts: 0,
			state: 'waiting', sizeMB: t.sizeMB ?? 0, origin: t.start, cls: t.cls, workMs: t.workMs, waiter: t.waits ? t : undefined };
		if (!jobs.queue(node.id).admit(job)) return k.path.reject(t, at, node.label + ' queue is full.');
		t.enqueuedAt = at;
		// A sender that waits for the result is answered by the worker that finishes the job.
		if (!t.waits) k.path.reply(t, at);
		startJobs(k, at);
	}
}
