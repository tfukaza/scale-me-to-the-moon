import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots, type WorkerSlot } from '../game/resources/workers';
import { fifo } from '../game/work-queue';
import type { Connections } from './connections';
import type { Board, Machine } from './topology';
import type { Trace } from './workload';

/** A transcode waiting in a job queue or running on a worker slot. */
export interface MediaJob extends Delivery {
	/** The video the job transcodes. */
	readonly key: number;
	readonly sizeMB: number;
	/** When the upload that asked for it began. */
	readonly origin: number;
	readonly cls?: string;
	/** The job's slot time in ms, when it is not a transcode whose time follows its size. */
	readonly workMs?: number;
	/** The request waiting for this job to finish, which replies when it does. Unset, the sender had a receipt. */
	readonly waiter?: Trace;
	/** The request that carries the result to object storage, made when a slot starts the job. */
	trace?: Trace;
}
type Queue = BrokerQueue<MediaJob>;
type Slot = WorkerSlot<MediaJob, Queue>;

/** Transcoding slots per capacity level of a worker machine: FFmpeg runs one job per core. */
export const slotsPerLevel = 2;
/** Simulated ms one slot takes to transcode one megabyte of upload. */
export const transcodeMsPerMB = 6;
/** Jobs one queue holds before it refuses new ones. */
export const queueCapacity = 400;

/**
 * The job queues and worker slots of a floor. Each queue machine keeps a `BrokerQueue` under its id; every worker
 * machine has `slotsPerLevel` slots per level, drawing from the queues cabled to it. The machines' stations
 * decide when work is queued and what happens when it is done; this only holds it. Times are simulated ms.
 */
export class MediaJobs {
	private readonly queues = new Map<string, Queue>();
	private slots = new WorkerSlots<MediaJob, Queue>();
	private signature = '';

	/** `allocate` hands out request ids, for the requests that carry finished work to storage. */
	constructor(readonly allocate: () => number, private readonly pickup?: (job: MediaJob, slot: number, at: number) => void) {}

	queue(id: string) {
		let queue = this.queues.get(id);
		if (!queue) this.queues.set(id, queue = new BrokerQueue<MediaJob>({ capacity: queueCapacity, policy: fifo, ack: 'commit', deliveries: 3 }));
		return queue;
	}

	/** Jobs waiting in queue `id`. */
	depth(id: string) { return this.queues.get(id)?.depth ?? 0; }
	/** Slots of worker `id` with a job under way at `at`. */
	busy(id: string, at: number) {
		let busy = 0;
		for (const slot of this.slots.slots) if (slot.node === id && slot.job && slot.due > at) busy++;
		return busy;
	}

	/**
	 * Matches the slots to the installed workers: their levels and the queues cabled to them. A change rebuilds
	 * the slots, and work under way goes back to its queue to be taken again.
	 */
	sync(board: Board, graph: Connections) {
		const workers = board.nodes.filter(node => node.kind === 'encoder');
		// A worker checks the queues of its preferred lane first, then the rest in board order.
		const sources = (worker: Machine) => board.nodes
			.filter(node => node.kind === 'broker' && graph.from(node.id).some(target => target.id === worker.id))
			.sort((a, b) => Number(worker.first !== undefined && b.lane === worker.first) - Number(worker.first !== undefined && a.lane === worker.first));
		const signature = workers.map(worker => worker.id + ':' + worker.level + ':' + (worker.slots ?? slotsPerLevel) + ':' +
			sources(worker).map(q => q.id + '=' + (q.lane ?? '')).join('+')).join(',');
		if (signature === this.signature) return;
		this.signature = signature;
		for (const slot of this.slots.slots) if (slot.job) slot.owner?.fail(slot.job, 0);
		this.slots = new WorkerSlots<MediaJob, Queue>();
		for (const worker of workers) {
			const from = sources(worker).map(queue => this.queue(queue.id));
			if (from.length) this.slots.add(worker.id, from, worker.level * (worker.slots ?? slotsPerLevel));
		}
	}

	/** Starts queued jobs on free slots. `start` returns how long each one takes and is told which slot took it. */
	dispatch(at: number, start: (job: MediaJob, slot: Slot) => number) {
		this.slots.dispatch(at, () => true, (job, slot) => {
			const duration = start(job, slot);
			this.pickup?.(job, slot.index, at);
			return duration;
		});
	}

	/** Frees the slots whose jobs are due by `at` and hands each finished job to `done`. */
	finish(at: number, done: (job: MediaJob, slot: Slot, queue: Queue) => void) {
		this.slots.finish(at, (job, slot, queue) => {
			queue.settle(job);
			done(job, slot, queue);
		});
	}
}

/** How long one slot takes on `job`: its own slot time, or a transcode's time for its size. */
export function jobMs(job: MediaJob) {
	return job.workMs ?? transcodeMs(job.sizeMB);
}

/** How long one slot takes to transcode `sizeMB`. A larger worker has more slots, not faster ones. */
export function transcodeMs(sizeMB: number) {
	return Math.max(1, Math.round(sizeMB * transcodeMsPerMB));
}
