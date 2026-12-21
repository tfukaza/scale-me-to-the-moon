import { jobMs, type MediaJob } from '../../factory/media-jobs';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { queueFull } from './processor';
import { targets } from './routing';

/** Starts every queued job a free slot can take, and wakes each slot's worker when its job is due. */
export function startJobs(k: Kernel, at: number) {
	k.jobs?.dispatch(at, worker => k.online(worker, at), (job, slot) => {
		// A worker that loses power before the job is done drops it then.
		const whole = jobMs(job), lost = k.lostAt(slot.node, at, at + whole);
		const duration = lost === undefined ? whole : lost - at;
		if (lost !== undefined) slot.cut = true;
		const worker = k.graph.machine(slot.node);
		const waiter = job.waiter;
		if (waiter) {
			// The sender is still waiting: its request stays open while the job runs, and replies when it is done.
			if (worker) {
				k.traffic?.stay(waiter, worker.id, at, at, at + duration);
				waiter.steps.push({ name: worker.label, node: worker.id, kind: worker.kind, wait: at - job.eligible,
					operation: 'Render ' + (job.cls ?? 'job') + ' of shot ' + job.key });
			}
			k.schedule(at + duration, { kind: 'due', node: slot.node });
			return duration;
		}
		// What the job made is carried to a store: a file to object storage, or a feed copy written to a database or cache.
		const trace: Trace = { id: k.jobs!.allocate(), kind: job.kind === 'copy' ? 'edit' : 'read', key: job.key, start: at + duration, steps: [], version: 0,
			expected: 0, ms: 0, ok: false, op: 'store', cls: job.cls, sizeMB: job.sizeMB, origin: job.origin };
		job.trace = trace;
		if (worker) {
			k.traffic?.stay(trace, worker.id, at, at, at + duration);
			trace.steps.push({ name: worker.label, node: worker.id, kind: worker.kind, wait: 0,
				operation: (job.kind === 'render' ? 'Render ' + (job.cls ?? 'job') + ' of shot ' : job.kind === 'copy' ? 'Copy post ' : 'Transcode video ') + job.key });
		}
		k.schedule(at + duration, { kind: 'due', node: slot.node });
		return duration;
	});
}

/**
 * Job workers such as FFmpeg or a render node. They take no requests: their slots draw jobs from the queues cabled
 * to them. A job whose sender waits replies to it when done; every other finished job is sent to the object storage
 * the worker is cabled to.
 */
export class EncoderStation implements Station {
	admit(_trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return queueFull(node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		k.path.reject(t, at, node.label + ' takes jobs only from a queue.');
	}

	/** A worker back from an outage looks at its queues again. */
	wake(_node: Machine, at: number, k: Kernel) {
		startJobs(k, at);
	}

	due(node: Machine, at: number, k: Kernel) {
		k.jobs?.finish(at, (job: MediaJob) => {
			if (job.waiter) return k.path.reply(job.waiter, at);
			const trace = job.trace;
			if (!trace) return;
			const worker = k.graph.machine(trace.steps[0]?.node ?? node.id) ?? node;
			const copy = job.kind === 'copy';
			const store = targets(k, worker).find(target => copy ? target.kind === 'primary' || target.kind === 'cache' : target.kind === 'object');
			if (!store) {
				trace.failure = worker.label + (copy ? ' has no database or cache to write feed copies to.' : ' has no object storage to keep the transcoded video.');
				return k.finish(trace, at, false);
			}
			if (store.kind === 'cache')
				return k.path.hop(trace, worker, store, at, { role: 'lookup', app: worker.id, set: true, reason: 'Set feed copy of post ' + job.key });
			k.path.hop(trace, worker, store, at, { role: 'store', via: worker.id, reason: copy ? 'Write feed copy of post ' + job.key : 'Store transcoded video ' + job.key });
		}, (job, outcome) => {
			// The sender of a job the queue gave up on hears so; a job that will be handed out again keeps it waiting.
			if (outcome !== 'retry' && job.waiter) k.path.reject(job.waiter, at, 'The queue gave up on the job after ' + job.attempts + ' deliveries.');
			if (outcome === 'retry') k.schedule(job.eligible, { kind: 'due', node: node.id });
		});
		startJobs(k, at);
	}
}
