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
interface SavedSlot { node: string; index: number; queue: string; job: number; started: number; due: number; cut?: boolean }

/** Transcoding slots per capacity level of a worker machine: FFmpeg runs one job per core. */
export const slotsPerLevel = 2;
/** Simulated ms one slot takes to write one feed copy of a post, unless its class says. */
export const copyMs = 4;
/** Simulated ms one slot takes to transcode one megabyte of upload. */
const transcodeMsPerMB = 6;
/** A queue's rules unless its machine says otherwise: how many jobs may wait, and how often one is handed out. */
const queueCapacity = 400, queueDeliveries = 3;
/** What a queue does with a job whose worker lost power: hands it out again, or sets it aside for good. */
export type JobFailure = 'retry' | 'lost' | 'dead';

/**
 * The job queues and worker slots of a floor. Each queue machine keeps a `BrokerQueue` under its id; every worker
 * machine has `slotsPerLevel` slots per level, drawing from the queues cabled to it. The machines' stations
 * decide when work is queued and what happens when it is done; this only holds it. Times are simulated ms.
 */
export class MediaJobs {
	private readonly queues = new Map<string, Queue>();
	private slots = new WorkerSlots<MediaJob, Queue>();
	private signature = '';
	/** Jobs each queue set aside for good: handed out as often as its rules allow, and never confirmed. */
	private dead = 0;
	private readonly retryMs = new Map<Queue, number>();
	/** Saved slots waiting for `sync` to rebuild the workers they belong to. */
	private resuming?: SavedSlot[];

	/** `allocate` hands out request ids, for the requests that carry finished work to storage. */
	constructor(readonly allocate: () => number, private readonly pickup?: (job: MediaJob, slot: number, at: number) => void) {}

	queue(id: string) {
		let queue = this.queues.get(id);
		if (!queue) this.queues.set(id, queue = new BrokerQueue<MediaJob>({ capacity: queueCapacity, policy: fifo, ack: 'commit', deliveries: queueDeliveries }));
		return queue;
	}
	/** Jobs set aside for good so far, and finished work that never reached its store. */
	get deadLetters() { return this.dead; }
	/** A worker finished a job and what it made did not reach the store. */
	lose() { this.dead++; }
	/** The share of worker `id`'s slots with a job under way at `at`. */
	load(id: string, at: number) {
		let slots = 0, busy = 0;
		for (const slot of this.slots.slots) if (slot.node === id) { slots++; if (slot.job && slot.due > at) busy++; }
		return slots ? busy / slots : 0;
	}
	/** How long the oldest job still waiting in a queue has waited at `at`. 0 when none waits. */
	lag(at: number) {
		let oldest = at;
		for (const queue of this.queues.values())
			for (const job of queue.jobs) if (job.state === 'waiting' && job.origin < oldest) oldest = job.origin;
		return at - oldest;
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
		// A queue's rules are its machine's settings, and follow them while it runs.
		for (const node of board.nodes) if (node.kind === 'broker') {
			const queue = this.queue(node.id);
			queue.rules = { ...queue.rules, capacity: node.queue?.capacity ?? queueCapacity, deliveries: node.queue?.deliveries ?? queueDeliveries };
			this.retryMs.set(queue, node.queue?.retryMs ?? 0);
		}
		const signature = workers.map(worker => worker.id + ':' + worker.level + ':' + (worker.slots ?? slotsPerLevel) + ':' +
			sources(worker).map(q => q.id + '=' + (q.lane ?? '')).join('+')).join(',');
		if (signature === this.signature) return;
		this.signature = signature;
		// Work under way stays on its slot when the slot is still there after the change, and on a restored floor
		// goes back on the slot it was saved on. Work whose slot is gone returns to its queue to be taken again.
		const under = this.resuming ?? this.save().slots;
		this.resuming = undefined;
		this.slots = new WorkerSlots<MediaJob, Queue>();
		for (const worker of workers) {
			const from = sources(worker).map(queue => this.queue(queue.id));
			if (from.length) this.slots.add(worker.id, from, worker.level * (worker.slots ?? slotsPerLevel));
		}
		for (const saved of under) {
			const owner = this.queues.get(saved.queue);
			const job = owner?.jobs.find(job => job.id === saved.job && job.state === 'working');
			if (!owner || !job) continue;
			const slot = this.slots.slots.find(slot => slot.node === saved.node && slot.index === saved.index && !slot.job && slot.sources.includes(owner));
			if (!slot) { owner.fail(job, 0); continue; }
			slot.job = job;
			slot.owner = owner;
			slot.started = saved.started;
			slot.due = saved.due;
			slot.cut = saved.cut;
		}
	}

	/**
	 * Cuts short the work on each slot whose worker `lostAt` says loses power before the work is due: the slot's
	 * work ends then, unfinished, and `wake` is asked to call the worker at that moment.
	 */
	foresee(at: number, lostAt: (worker: string, from: number, until: number) => number | undefined, wake: (at: number, worker: string) => void) {
		for (const slot of this.slots.slots) {
			if (!slot.job || slot.cut || slot.due <= at) continue;
			const lost = lostAt(slot.node, Math.max(at, slot.started), slot.due);
			if (lost === undefined) continue;
			slot.cut = true;
			slot.due = Math.max(at, lost);
			wake(slot.due, slot.node);
		}
	}

	/** Every queue's jobs and every slot's work under way, as plain data for a checkpoint. A job is saved once, in its queue. */
	save() {
		const names = new Map<Queue, string>();
		for (const [id, queue] of this.queues) names.set(queue, id);
		const slots: SavedSlot[] = [];
		for (const slot of this.slots.slots) if (slot.job && slot.owner)
			slots.push({ node: slot.node, index: slot.index, queue: names.get(slot.owner) ?? '', job: slot.job.id, started: slot.started, due: slot.due,
				...(slot.cut ? { cut: true } : {}) });
		return { queues: [...this.queues].map(([id, queue]) => ({ id, jobs: queue.jobs })), slots, dead: this.dead };
	}
	/** Takes back what `save` gave. The slots are filled by the next `sync`, which knows the workers. */
	restore(saved?: ReturnType<MediaJobs['save']>) {
		this.queues.clear();
		this.slots = new WorkerSlots<MediaJob, Queue>();
		this.signature = '';
		for (const { id, jobs } of saved?.queues ?? []) this.queue(id).jobs.push(...jobs);
		this.resuming = saved?.slots;
		this.dead = saved?.dead ?? 0;
	}

	/** Starts queued jobs on the free slots of workers `online` says have power. `start` returns how long each one takes and is told which slot took it. */
	dispatch(at: number, online: (worker: string) => boolean, start: (job: MediaJob, slot: Slot) => number) {
		this.slots.dispatch(at, slot => online(slot.node), (job, slot) => {
			const duration = start(job, slot);
			this.pickup?.(job, slot.index, at);
			return duration;
		});
	}

	/**
	 * Frees the slots whose jobs are due by `at` and hands each finished job to `done`. A job cut short because its
	 * worker lost power was never confirmed: its queue hands it out again after its retry delay, or sets it aside
	 * once it is out of deliveries, and `failed` is told which.
	 */
	finish(at: number, done: (job: MediaJob, slot: Slot, queue: Queue) => void, failed: (job: MediaJob, outcome: JobFailure) => void) {
		this.slots.finish(at, (job, slot, queue) => {
			const cut = slot.cut;
			slot.cut = undefined;
			if (!cut) {
				queue.settle(job);
				return done(job, slot, queue);
			}
			const outcome = queue.fail(job, at + (this.retryMs.get(queue) ?? 0));
			if (outcome !== 'retry') this.dead++;
			failed(job, outcome);
		});
	}
}

/** How long one slot takes on `job`: its own slot time, or a transcode's time for its size. */
export function jobMs(job: MediaJob) {
	return job.workMs ?? transcodeMs(job.sizeMB);
}

/** How long one slot takes to transcode `sizeMB`. A larger worker has more slots, not faster ones. */
function transcodeMs(sizeMB: number) {
	return Math.max(1, Math.round(sizeMB * transcodeMsPerMB));
}
