import { fifo, WorkDispatcher, type DispatchPolicy } from '../game/work-queue';
import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots, type WorkSource } from '../game/resources/workers';
import { CustomerMonitor } from './monitor';
import { messageHopMs, Traffic, type Packet } from '../game/traffic';

export const premiereLeaseLimit = 24;
export const premierePassKey = 'moon-campaign-v3:video:won:v2';
export const premiereLegacyPassKey = 'moon-campaign-v3:video:won';

export type Policy = 'Arrival order' | 'Previews first' | 'HD first';
export interface PolicyChange {
	at: number;
	policy: Policy;
}
export interface RenderCheckpoint {
	workers: number;
	leasedWorkers: number;
	firstUpload: number;
	time: number;
	policyTimeline: PolicyChange[];
}
export interface Job<Worker extends string | number = number> {
	upload: number;
	type: 'Preview' | 'HD';
	duration: number;
	left: number;
	done: number | null;
	worker: Worker | null;
	availableAt?: number;
}
/** A render job as the farm's queue holds it. `job` is the reading the floor and the reports show. */
interface Render extends Delivery { readonly job: Job }
type FarmEvent = { readonly kind: 'done' | 'round' };
/** How long one step of the farm's host plays. */
const stepMs = 250;
/** How a queue hands out renders under each of the farm's policies. */
export const dispatchOf = (policy: Policy): DispatchPolicy => ({ ...fifo, discipline: policy === 'Arrival order' ? 'fifo' : 'strict',
	preferred: policy === 'Previews first' ? 'Preview' : 'HD' });

/**
 * A pool of FFmpeg workers rendering a preview and an HD copy of each uploaded film. The policy and the number
 * of workers can change while it runs: a change takes effect from the farm's current moment, and a render
 * whose worker is taken away returns to the queue with the work it has left.
 */
export class RenderFarm {
	/**
	 * A render that ends at a moment is finished by the time the clock stands on it; the free worker's next
	 * job starts as the clock moves on, so a policy or pool change made at that moment applies to it.
	 */
	private readonly engine: Engine<FarmEvent>;
	private readonly finishes: Wakes;
	private readonly rounds: Wakes;
	private readonly queue = new BrokerQueue<Render>({ capacity: Infinity, policy: fifo, ack: 'commit', deliveries: Infinity });
	private readonly pool = new WorkerSlots<Render, BrokerQueue<Render>>();
	get time() { return this.engine.now / 1000; }
	private readonly monitor = new CustomerMonitor();
	openingPolicy?: Policy | 'Mixed policies';
	readonly policyTimeline: PolicyChange[] = [];
	get dashboard() {
		const { previews, hd } = this.counts;
		return this.monitor.snapshot([
			{ id: 'opening', label: 'Ready at opening', value: this.checkpoint ? this.checkpoint.previews + ' / 8' : 'Upcoming' },
			{ id: 'waiting', label: 'Previews still rendering', value: 8 - previews },
			{ id: 'pool', label: 'Render workers', value: this.workers },
			{ id: 'hd', label: 'HD copies ready', value: hd },
		], this.time);
	}
	jobs: Job[] = [];
	checkpoint: { previews: number; hd: number } | null = null;
	constructor(
		public workers = 2,
		public policy: Policy = 'Arrival order',
		private readonly firstUpload = 1,
		private readonly leasedWorkers?: number,
		uploads = 8,
	) {
		this.engine = new Engine<FarmEvent>({
			open: () => undefined,
			close() {},
			handle: (at, event) => event.kind === 'done' ? this.finish(at) : this.dispatch(at),
		}, 7143, { intervalMs: stepMs });
		this.finishes = new Wakes(at => this.engine.schedule(at, { kind: 'done' }, 'boundary'));
		this.rounds = new Wakes(at => this.engine.schedule(at, { kind: 'round' }));
		enqueueUploads(this.jobs, firstUpload, uploads);
		for (const [index, job] of this.jobs.entries())
			this.queue.admit({ id: index + 1, kind: job.type, key: job.upload, eligible: 0, attempts: 0, state: 'waiting', job });
	}
	/** Renders that end at `at` are done; their workers take new work as the clock moves on. */
	private finish(at: number) {
		this.finishes.begin(at);
		this.pool.finish(at, (render, _slot, queue) => {
			queue.settle(render);
			render.job.left = 0;
			render.job.done = at / 1000;
			this.rounds.at(at);
		});
	}
	/** Each free worker takes the next render the policy gives it, for as long as that render has left. */
	private dispatch(at: number) {
		this.rounds.begin(at);
		this.pool.dispatch(at, () => true, (render, slot) => {
			const ms = render.job.left * 1000;
			render.job.worker = slot.index + 1;
			this.finishes.at(at + ms);
			return ms;
		});
	}
	/** Brings the pool and the queue's order in line with the `workers` and `policy` the player has set. */
	private install(at: number) {
		const have = this.pool.slots.length;
		if (this.workers > have) this.pool.add('farm', [this.queue], this.workers - have);
		else if (this.workers < have) this.pool.remove(have - this.workers, at, (render, slot, queue) => {
			render.job.left = (slot.due - at) / 1000;
			render.job.worker = null;
			queue.fail(render, at);
		});
		this.queue.rules = { ...this.queue.rules, policy: dispatchOf(this.policy) };
	}
	/** The farm's jobs as packets: waiting at the intake, crossing to a worker, rendering there. Rebuilt per call. */
	private readonly traffic = new Traffic();
	floorActivity(workerIds: readonly string[]) {
		const traffic = this.traffic, now = this.time * 1000;
		traffic.clear();
		const active = new Map<string, string>();
		let waiting = 0;
		for (let i = 0; i < this.jobs.length; i++) {
			const job = this.jobs[i];
			const packet = { id: i + 1, kind: 'job' as const, key: job.upload };
			const queued = (job.availableAt ?? 0) * 1000;
			if (job.worker === null) {
				if (job.done === null) {
					waiting++;
					traffic.stay(packet, 'intake', queued, Infinity, Infinity);
				}
				continue;
			}
			const worker = workerIds[job.worker - 1];
			if (!worker) continue;
			const cable = 'intake>' + worker;
			if (job.done === this.time) {
				traffic.countReply(cable);
				traffic.leg(packet, 'intake', worker, now, now + messageHopMs, true);
			}
			if (job.done === null) {
				const started = now - (job.duration - job.left) * 1000;
				traffic.count(cable);
				traffic.stay(packet, 'intake', queued, started, started);
				traffic.leg(packet, 'intake', worker, started, started + messageHopMs);
				traffic.stay(packet, worker, started + messageHopMs, started + messageHopMs, started + job.duration * 1000);
				active.set(worker, 'Film ' + job.upload + ' · ' + job.type);
			}
		}
		traffic.roll();
		traffic.advance(now);
		return { flow: traffic.flow, replyFlow: traffic.replyFlow, traffic, active, waiting };
	}

	saveBatch(): RenderCheckpoint {
		return { workers: this.workers, leasedWorkers: this.leasedWorkers ?? this.workers,
			firstUpload: this.firstUpload, time: this.time, policyTimeline: this.policyTimeline.map(change => ({ ...change })) };
	}

	static restoreBatch(saved: RenderCheckpoint): RenderFarm | undefined {
		const { workers, leasedWorkers, firstUpload, time, policyTimeline } = saved;
		if (!Number.isInteger(workers) || workers < 1 || workers > 4 ||
			!Number.isInteger(leasedWorkers) || leasedWorkers < workers || leasedWorkers > 4 ||
			!Number.isSafeInteger(firstUpload) || firstUpload < 1 ||
			time < 6 || time > 40 || !Number.isInteger(time * 4) ||
			!Array.isArray(policyTimeline) || policyTimeline[0]?.at !== 0 ||
			policyTimeline.some((change, index) => !change || !Number.isInteger(change.at * 4) || change.at >= time ||
				(index > 0 && change.at <= policyTimeline[index - 1].at) ||
				!['Arrival order', 'Previews first', 'HD first'].includes(change.policy))) return;
		const farm = new RenderFarm(workers, policyTimeline[0].policy, firstUpload, leasedWorkers);
		let index = 0;
		while (!farm.finished && farm.time < time) {
			const change = policyTimeline[index];
			if (change?.at === farm.time) {
				farm.policy = change.policy;
				index++;
			}
			farm.step();
		}
		return farm.time === time ? farm : undefined;
	}

	batchFinishAt() {
		const replay = RenderFarm.restoreBatch(this.saveBatch());
		if (!replay) return;
		while (!replay.finished) replay.step();
		return replay.time;
	}

	testTraffic(count: 1 | 5) {
		if (this.workers === 0) return ['No connected render workers.'];
		// A quick try on a fresh farm of the same size and policy.
		const trial = new RenderFarm(this.workers, this.policy, 1, undefined, count);
		while (!trial.finished) trial.step();
		return trial.jobs.filter(job => job.type === 'Preview').map(job => 'Film ' + job.upload + ' · Preview ready at ' + job.done + ' s');
	}
	openingJobs() {
		const missedPreviews: number[] = [];
		const activeHd: number[] = [];
		for (const job of this.jobs) {
			if (job.done !== null) continue;
			if (job.type === 'Preview') missedPreviews.push(job.upload);
			else if (job.worker !== null) activeHd.push(job.upload);
		}
		return { missedPreviews, activeHd };
	}

	get passedOpening() {
		return this.checkpoint?.previews === 8 && this.hourlyLease <= premiereLeaseLimit;
	}
	get finished() {
		return this.jobs.every((j) => j.done !== null);
	}
	get hourlyLease() { return (this.leasedWorkers ?? this.workers) * 8; }
	get counts() {
		return {
			previews: this.jobs.filter((j) => j.done !== null && j.type === 'Preview').length,
			hd: this.jobs.filter((j) => j.done !== null && j.type === 'HD').length,
		};
	}
	step() {
		if (this.finished) return;
		if (this.policyTimeline.at(-1)?.policy !== this.policy) {
			this.policyTimeline.push({ at: this.time, policy: this.policy });
		}
		const at = this.engine.now;
		this.install(at);
		this.rounds.at(at);
		this.engine.advanceTo(at + stepMs);
		for (const slot of this.pool.slots) if (slot.job) slot.job.job.left = (slot.due - this.engine.now) / 1000;
		this.observe();
	}

	/** The festival opens at six seconds: what was ready then, and when the last preview caught up. */
	private observe() {
		if (this.time === 6) {
			this.checkpoint = this.counts;
			this.openingPolicy = this.policyTimeline.length === 1 ? this.policyTimeline[0].policy : 'Mixed policies';
			const missing = 8 - this.checkpoint.previews;
			if (missing) this.monitor.observe(this.time, { key: 'opening', target: 'opening',
				message: missing + (missing === 1 ? ' film missed its opening preview.' : ' films missed their opening previews.'),
				detail: 'At opening, ' + this.checkpoint.previews + ' of 8 previews were playable.' });
		}
		if (this.time > 6 && this.counts.previews === 8)
			this.monitor.resolve(this.time, 'opening', 'All eight previews are now playable.');
	}
	get openingTimeline() {
		return this.policyTimeline.filter(change => change.at < 6);
	}
}

export function enqueueUploads<Worker extends string | number>(jobs: Job<Worker>[], first: number, count: number, availableAt?: number) {
	for (let upload = first; upload < first + count; upload++)
		for (const type of ['Preview', 'HD'] as const) {
			const duration = type === 'Preview' ? 1 : 4;
			jobs.push({ upload, type, duration, left: duration, done: null, worker: null, ...(availableAt === undefined ? {} : { availableAt }) });
		}
}
/** What a floor hears about its renders as its pool works, so it can put them in its packet record. Times are simulated ms. */
export interface RenderWatch<Worker extends string | number> {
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
export interface RenderPlaces<Worker extends string | number> {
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
