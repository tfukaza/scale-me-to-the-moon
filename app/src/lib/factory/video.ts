import { canDispatch, fifo, WorkDispatcher, type DispatchPolicy } from '../game/work-queue';
import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { CustomerMonitor } from './monitor';
import { messageHopMs, Traffic } from '../game/traffic';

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
const dispatchOf = (policy: Policy): DispatchPolicy => ({ ...fifo, discipline: policy === 'Arrival order' ? 'fifo' : 'strict',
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
/** The render pool of the Sandbox and the Everything Floor, which keep their jobs in their own saved state. */
export function advanceRenderPool<Worker extends string | number>(
	jobs: Job<Worker>[], workers: readonly Worker[], policy: Policy, start: number, end: number,
	dispatcher = new WorkDispatcher(), override?: DispatchPolicy,
) {
	const dispatch: DispatchPolicy = override ?? dispatchOf(policy);
	const active = new Set<number>();
	let now = start;
	while (now < end) {
		const running: Job<Worker>[] = [];
		active.clear();
		for (const job of jobs) if (job.done === null && job.worker !== null) active.add(job.upload);
		for (const worker of workers) {
			let owned = jobs.find(j => j.done === null && j.worker === worker);
			if (!owned) {
				const ready = (j: Job<Worker>) => j.done === null && j.worker === null && (j.availableAt ?? start) <= now;
				owned = dispatcher.take(jobs, dispatch, j => ready(j) && canDispatch(dispatch.ordering, j.upload, active), j => j.type,
					j => j.done===null && (j.availableAt ?? start)<=now ? j.upload : undefined);
				if (owned) { owned.worker = worker; active.add(owned.upload); }
			}
			if (owned) running.push(owned);
		}
		let next = end;
		for (const job of running) next = Math.min(next, now + job.left);
		if (running.length < workers.length) {
			for (const job of jobs) {
				if (job.done !== null || job.worker !== null || (job.availableAt ?? start) <= now) continue;
				next = Math.min(next, job.availableAt!);
			}
		}
		for (const job of running) {
			job.left -= next - now;
			if (job.left <= 1e-9) {
				job.left = 0;
				job.done = next;
			}
		}
		now = next;
	}
}
