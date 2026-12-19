import { fifo, WorkDispatcher, type DispatchPolicy } from '../game/work-queue';
import { WorkerSlots, type WorkSource } from '../game/resources/workers';
import { Traffic, type Packet } from '../game/traffic';
export type Policy = 'Arrival order' | 'Previews first' | 'HD first';

export interface Job<Worker extends string | number = number> {
	upload: number;
	type: 'Preview' | 'HD';
	duration: number;
	left: number;
	done: number | null;
	worker: Worker | null;
	availableAt?: number;
}

/** How a queue hands out renders under each of the farm's policies. */
export const dispatchOf = (policy: Policy): DispatchPolicy => ({ ...fifo, discipline: policy === 'Arrival order' ? 'fifo' : 'strict',
	preferred: policy === 'Previews first' ? 'Preview' : 'HD' });

export function enqueueUploads<Worker extends string | number>(jobs: Job<Worker>[], first: number, count: number, availableAt?: number) {
	for (let upload = first; upload < first + count; upload++)
		for (const type of ['Preview', 'HD'] as const) {
			const duration = type === 'Preview' ? 1 : 4;
			jobs.push({ upload, type, duration, left: duration, done: null, worker: null, ...(availableAt === undefined ? {} : { availableAt }) });
		}
}
/** What a floor hears about its renders as its pool works, so it can put them in its packet record. Times are simulated ms. */
interface RenderWatch<Worker extends string | number> {
	/** `worker` works on `job` from `at` until `until`. `taken` when it took the job at `at`, not when it goes on with one it held. */
	working(job: Job<Worker>, worker: Worker, at: number, until: number, taken: boolean): void;
	/** `worker` finished `job` at `at`. */
	finished(job: Job<Worker>, worker: Worker, at: number): void;
}
/** One cable crossing between a render's store and its worker. `back` crosses the cable against its direction. */
export interface RenderHop {
	readonly from: string;
	readonly to: string;
	readonly latency: number;
	readonly back?: boolean;
}
/** Where a floor's renders are: a packet id for each, each worker's machine and the cables between it and the store. */
interface RenderPlaces<Worker extends string | number> {
	id(job: Job<Worker>): number;
	machine(worker: Worker): string;
	/** The cables from the store to `worker`, or with `result` from `worker` back to the store. */
	route(worker: Worker, result: boolean): readonly RenderHop[];
}
/**
 * Puts a pool's renders in a floor's packet record. A render waits at its store, crosses to the worker that takes
 * it, sits there while it renders, and the result crosses back. A render that takes several stretches is one
 * stay per stretch, so nothing has to be remembered between them.
 */
export class RenderPackets<Worker extends string | number> implements RenderWatch<Worker> {
	constructor(private readonly traffic: Traffic, private readonly places: RenderPlaces<Worker>) {}
	/** `job` waits at `store` from `at` until a worker takes it. Says nothing new about a render already waiting. */
	waiting(job: Job<Worker>, store: string, at: number) {
		this.traffic.enqueue(this.packet(job), store, at);
	}
	working(job: Job<Worker>, worker: Worker, at: number, until: number, taken: boolean) {
		const packet = this.packet(job);
		let arrive = at;
		if (taken) {
			this.traffic.dequeue(packet.id, at);
			arrive = this.cross(packet, this.places.route(worker, false), at);
		}
		this.traffic.stay(packet, this.places.machine(worker), arrive, arrive, until);
	}
	finished(job: Job<Worker>, worker: Worker, at: number) {
		const packet = this.packet(job);
		this.traffic.end(packet.id, this.cross(packet, this.places.route(worker, true), at), false);
	}
	private packet(job: Job<Worker>): Packet {
		return { id: this.places.id(job), kind: 'job', key: job.upload };
	}
	private cross(packet: Packet, hops: readonly RenderHop[], at: number) {
		let t = at;
		for (const hop of hops) {
			this.traffic.leg(packet, hop.from, hop.to, t, t + hop.latency, hop.back);
			t += hop.latency;
		}
		return t;
	}
}
/** A packet id for the render of `upload` and `type` at the floor's store number `store`, apart from every request's id. */
export const renderPacketId = (upload: number, type: Job['type'], store = 0) =>
	-(2 ** 40 + store * 2 ** 24 + upload * 2 + Number(type === 'HD'));

/** A floor's saved renders as a queue its workers draw from: the next one the policy gives of those that have arrived. */
class SavedRenders<Worker extends string | number> implements WorkSource<Job<Worker>> {
	private readonly dispatcher = new WorkDispatcher();
	constructor(private readonly jobs: readonly Job<Worker>[], private readonly policy: DispatchPolicy, private readonly since: number) {}
	private arrival(job: Job<Worker>) { return (job.availableAt ?? this.since) * 1000; }
	take(at: number) {
		return this.dispatcher.take(this.jobs, this.policy, job => job.done === null && job.worker === null && this.arrival(job) <= at, job => job.type);
	}
	/** When the next render that has not arrived by `at` does. */
	nextArrival(at: number) {
		let next = Infinity;
		for (const job of this.jobs) {
			if (job.done !== null || job.worker !== null) continue;
			const arrival = this.arrival(job);
			if (arrival > at && arrival < next) next = arrival;
		}
		return next;
	}
}

/**
 * The render pool of the Sandbox and the Everything Floor from `start` to `end`, in seconds. Those floors keep
 * their renders in their own saved state, so the pool's `WorkerSlots` are set up for the stretch from what each
 * job says: a worker goes on with the render it holds, and a free one takes the next the policy gives it. A render
 * held by a worker that is not in `workers` waits for that worker.
 */
export function advanceRenderPool<Worker extends string | number>(
	jobs: Job<Worker>[], workers: readonly Worker[], policy: Policy, start: number, end: number, watch?: RenderWatch<Worker>,
) {
	const from = start * 1000, until = end * 1000;
	const queue = new SavedRenders(jobs, dispatchOf(policy), start);
	const pool = new WorkerSlots<Job<Worker>, SavedRenders<Worker>>();
	pool.add('render', [queue], workers.length);
	for (const slot of pool.slots) {
		const job = jobs.find(job => job.done === null && job.worker === workers[slot.index]);
		if (!job) continue;
		pool.place([slot], 0, job, queue, from, job.left * 1000);
		watch?.working(job, workers[slot.index], from, Math.min(slot.due, until), false);
	}
	for (let now = from; ; ) {
		pool.finish(now, (job, slot) => {
			job.left = 0;
			job.done = now / 1000;
			watch?.finished(job, workers[slot.index], now);
		});
		if (now >= until) break;
		pool.dispatch(now, () => true, (job, slot) => {
			const worker = job.worker = workers[slot.index], ms = job.left * 1000;
			watch?.working(job, worker, now, Math.min(now + ms, until), true);
			return ms;
		});
		let next = until, idle = false;
		for (const slot of pool.slots) {
			if (slot.job === undefined) idle = true;
			else if (slot.due < next) next = slot.due;
		}
		if (idle) next = Math.min(next, queue.nextArrival(now));
		now = next;
	}
	for (const slot of pool.slots) if (slot.job !== undefined) slot.job.left = (slot.due - until) / 1000;
}
