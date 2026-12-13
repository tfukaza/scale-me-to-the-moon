import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots, type WorkerSlot } from '../game/resources/workers';
import type { DispatchPolicy } from '../game/work-queue';
import { messageHopMs as hopMs } from '../game/traffic';
import type { SimulationComponent, Target } from './runtime';
import { lease, type Installation, type Installed } from './equipment';

interface Job {
	at: number;
	kind: string;
	key: number;
	duration: number;
	consumer: 'encode' | 'worker';
	effect?: 'publish' | 'reserve' | 'ship' | 'commit';
	failure?: 'before-write' | 'lost-ack' | 'malformed';
}
/** A job on the floor. The batch states its times in seconds; the queue's own clock is in ms. */
interface Work extends Job, Delivery {
	readonly kind: string;
	readonly key: number;
	/** When it finished, in ms. */
	done?: number;
	/** The queue that accepted it. */
	queue?: string;
	/** The worker running it. */
	worker?: string;
	/** Why it left the floor unfinished. */
	terminal?: string;
}
export interface Batch {
	jobs: Job[];
	ingressOutage?: { from: number; until: number };
	end: number;
	targets: Target[];
	brief: string;
}
const target = (metric: string, threshold: number, maximum = false) => ({ metric, threshold, maximum });
const job = (kind: string, key: number, duration: number, at = 0): Job => ({
	kind,
	key,
	duration,
	at,
	consumer: 'worker',
});
const films = Array.from({ length: 8 }, (_, i): Job[] => [
	{ ...job('Preview', i, 1), consumer: 'encode' },
	{ ...job('HD', i, 4), consumer: 'encode' },
]).flat();
export const batches: Readonly<Record<string, Batch>> = {
	'worker-capacity': {
		jobs: films,
		end: 40,
		brief:
			'The doors open at six seconds. Have eight playable previews ready, then finish all eight HD copies within the $24/hr lease.',
		targets: [
			target('Previews by 6 s', 8),
			target('HD copies finished', 8),
			target('Installed lease ($/hr)', 24, true),
		],
	},
	'private-render': {
		jobs: [
			{ ...films[1], effect: 'publish' },
			{ ...films[3], at: 3, effect: 'publish' },
		],
		ingressOutage: { from: 2, until: 10 },
		end: 14,
		brief:
			'Public ingress goes offline at 2 s. Deliver the film accepted before the outage to private storage. A second upload arrives during the outage.',
		targets: [target('Published renditions', 1)],
	},
	'priority-fairness': {
		jobs: [
			...Array.from({ length: 8 }, (_, i) => job('routine', i, 1)),
			...Array.from({ length: 10 }, (_, i) => job('urgent', i + 8, 1, 1 + Math.floor(i / 2))),
		],
		end: 12,
		brief:
			'Eight routine parcels wait from the night delivery, then ten urgent parcels arrive over five seconds. Handle at least seven urgent parcels within 2 s of their scan and five routine parcels within 6 s, on two Celery workers for $10/hr.',
		targets: [
			target('Urgent scans within 2 s', 7),
			target('Routine scans within 6 s', 5),
			target('Installed lease ($/hr)', 10, true),
		],
	},
	'keyed-order': {
		jobs: Array.from({ length: 3 }, (_, i): Job[] => [
			{ ...job('reserve', i, 3), effect: 'reserve' },
			{ ...job('ship', i, 1), effect: 'ship' },
		]).flat(),
		end: 12,
		brief: 'Each web shop order is a reserve job followed by a ship job. Ship all three orders by 8 s, and never ship an order before its stock is reserved.',
		targets: [target('Orders shipped by 8 s', 3), target('Premature shipments', 0, true)],
	},
	'idempotent-writes': {
		jobs: Array.from({ length: 7 }, (_, i) => ({
			...job('write', i, 1),
			effect: 'commit',
			failure: i === 0 ? 'before-write' : i === 1 ? 'lost-ack' : i === 2 ? 'malformed' : undefined,
		})),
		end: 12,
		brief:
			'A worker crashes, a receipt is lost, and one job is malformed. Acknowledge six committed writes, apply each once, and quarantine the malformed job by 12 seconds.',
		targets: [
			target('Settled writes', 6),
			target('Duplicate writes', 0, true),
			target('Malformed jobs quarantined', 1),
		],
	},
};

export function dispatchPolicy(settings: Installed['settings']): DispatchPolicy {
	return {
		discipline:
			settings.discipline === 'Strict priority'
				? 'strict'
				: settings.discipline === 'Weighted 2:1'
					? 'weighted'
					: 'fifo',
		preferred: settings.preferred ?? 'None',
		ordering:
			settings.ordering === 'FIFO per key' ? 'keyed' : settings.ordering === 'One at a time' ? 'serial' : 'parallel',
	};
}
interface Broker {
	node: Installed;
	queue: BrokerQueue<Work>;
}
type Slot = WorkerSlot<Work, BrokerQueue<Work>>;
/** How often the cables are metered. */
export const jobSampleMs = 250;
/** A lost receipt or a crash is retried after this long, and a full queue is asked again after this long. */
const redeliveryMs = 2000, admissionRetryMs = 1000;
const round = { kind: 'round' } as const;

/**
 * Jobs travelling from public ingress into the queues wired to it, and from each queue to the workers wired to
 * that queue. Everything is exact: a job is admitted at the moment it arrives, a worker takes one the moment it
 * frees, and a retry comes due at its own moment, each as a round on the engine's clock.
 */
export class JobNetwork implements SimulationComponent<string> {
	private readonly jobs: Work[];
	private readonly brokers = new Map<string, Broker>();
	private readonly owners = new Map<BrokerQueue<Work>, Broker>();
	private readonly workers = new WorkerSlots<Work, BrokerQueue<Work>>();
	private readonly tools = new Map<string, Installed>();
	private readonly outputs = new Map<string, Installed[]>();
	private readonly sources: Broker[] = [];
	private readonly records = new Map<string, Set<number>>();
	private readonly reserved = new Set<number>();
	private readonly gone = new Set<number>();
	private readonly engine: Engine<typeof round>;
	private readonly wakes: Wakes;
	private cursor = 0;
	private duplicates = 0;
	private early = 0;
	private published = 0;
	/** Every job as it waits in a queue, crosses to a worker and runs there. */
	get traffic() { return this.engine.traffic; }
	constructor(
		private readonly board: Installation,
		private readonly batch: Batch,
	) {
		this.jobs = batch.jobs.map((j, id) => ({ ...j, id, attempts: 0, eligible: j.at * 1000, state: 'waiting' }));
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		for (const [from, to] of board.links) {
			const node = nodes.get(to);
			if (!node) continue;
			const targets = this.outputs.get(from) ?? [];
			targets.push(node);
			this.outputs.set(from, targets);
		}
		for (const n of board.nodes)
			if (n.tool === 'queue') {
				const broker = { node: n, queue: new BrokerQueue<Work>({
					capacity: Number(n.settings.capacity ?? 16),
					policy: dispatchPolicy(n.settings),
					ack: n.settings.ack === 'After commit' ? 'commit' : 'handoff',
					deliveries: Number(n.settings.deliveries ?? 3),
				}) };
				this.brokers.set(n.id, broker);
				this.owners.set(broker.queue, broker);
			}
		const ingress = board.nodes.filter((n) => n.tool === 'fiber');
		const visited = new Set(ingress.map((node) => node.id));
		for (let i = 0; i < ingress.length; i++)
			for (const target of this.outputs.get(ingress[i].id) ?? []) {
				if (visited.has(target.id)) continue;
				visited.add(target.id);
				const broker = this.brokers.get(target.id);
				if (broker) this.sources.push(broker);
				else if (['gateway', 'router', 'app'].includes(target.tool)) ingress.push(target);
			}
		for (const n of board.nodes)
			if (n.tool === 'worker' || n.tool === 'encode') {
				this.tools.set(n.id, n);
				const queues: BrokerQueue<Work>[] = [];
				for (const broker of this.brokers.values()) if (this.outputs.get(broker.node.id)?.includes(n)) queues.push(broker.queue);
				this.workers.add(n.id, queues, n.level);
			}
		this.engine = new Engine<typeof round>({
			open: () => undefined,
			close: () => this.meter(),
			handle: at => this.round(at),
		}, 7143, { intervalMs: jobSampleMs });
		this.wakes = new Wakes(at => this.engine.schedule(at, round));
		for (const j of this.jobs) this.wakes.at(j.eligible);
	}
	/** A worker's attempt at `j` ends at `at`: the effect lands, or the queue hears nothing and decides what next. */
	private finish(j: Work, slot: Slot, queue: BrokerQueue<Work>, at: number) {
		const broker = this.owners.get(queue)!;
		const traffic = this.traffic;
		j.worker = undefined;
		const destination = this.outputs.get(slot.node);
		traffic.leg(this.packet(j), broker.node.id, slot.node, at, at + hopMs, true);
		traffic.countReply(broker.node.id + '>' + slot.node);
		const store = j.effect === 'commit' ? destination?.find((n) => n.tool === 'db' || n.tool === 'mysql')
			: j.effect === 'publish' ? destination?.find((n) => n.tool === 'object') : undefined;
		if (store) traffic.leg(this.packet(j), slot.node, store.id, at, at + hopMs);
		if (j.effect === 'commit') {
			const wrote = store && j.failure !== 'malformed' && !(j.failure === 'before-write' && j.attempts === 1);
			if (wrote) {
				const keys = this.records.get(store.id) ?? new Set();
				if (keys.has(j.key) && store.settings.dedup !== 'Reuse receipt') this.duplicates++;
				keys.add(j.key);
				this.records.set(store.id, keys);
			}
			// A queue that let go at handoff never learns of a lost receipt, so only a late one retries it.
			if (!wrote || (j.failure === 'lost-ack' && j.attempts === 1 && queue.rules.ack === 'commit')) {
				const outcome = queue.fail(j, at + redeliveryMs);
				if (outcome === 'lost') j.terminal = 'Lost after handoff';
				else if (outcome === 'dead') j.terminal = 'Dead letter';
				else this.wakes.at(j.eligible);
				return;
			}
		}
		queue.settle(j);
		if (j.effect === 'publish') {
			if (!destination?.some((n) => n.tool === 'object')) {
				j.terminal = 'No output storage';
				return;
			}
			this.published++;
		}
		if (j.effect === 'reserve') this.reserved.add(j.key);
		if (j.effect === 'ship' && !this.reserved.has(j.key)) {
			this.early++;
			j.terminal = 'Reservation missing';
			return;
		}
		j.done = at;
	}
	private packet(j: Work) {
		return { id: j.id, kind: 'job' as const, key: j.key };
	}
	/** A retried job is back in its queue, and a job that ended badly leaves the floor. */
	private settleFloor(at: number) {
		for (const j of this.jobs) {
			if (j.terminal) {
				if (this.gone.has(j.id)) continue;
				this.gone.add(j.id);
				this.traffic.end(j.id, at, true);
			} else if (j.queue && !j.worker && j.done === undefined) this.traffic.enqueue(this.packet(j), j.queue, at);
		}
	}
	/** Public ingress offers `j` to the next queue wired to it. */
	private offer(j: Work, at: number) {
		const outage = this.batch.ingressOutage;
		if (outage && at >= outage.from * 1000 && at < outage.until * 1000) {
			j.terminal = 'Ingress offline';
			return;
		}
		const broker = this.sources.length ? this.sources[this.cursor++ % this.sources.length] : undefined;
		if (!broker) {
			j.terminal = 'No connected queue';
			return;
		}
		if (!broker.queue.admit(j)) {
			if (broker.node.settings.overflow === 'Retry admission') {
				j.eligible = at + admissionRetryMs;
				this.wakes.at(j.eligible);
			} else j.terminal = 'Queue full';
			return;
		}
		j.queue = broker.node.id;
		this.traffic.enqueue(this.packet(j), broker.node.id, at);
	}
	/** Everything that falls due at `at`, in one order: work that ends, jobs that arrive, then free workers taking work. */
	private round(at: number) {
		const traffic = this.traffic;
		this.wakes.begin(at);
		this.workers.finish(at, (j, slot, queue) => this.finish(j, slot, queue, at));
		this.settleFloor(at);
		for (const j of this.jobs) if (!j.queue && !j.terminal && j.eligible <= at) this.offer(j, at);
		this.workers.dispatch(at, (slot, j) => j.consumer === this.tools.get(slot.node)!.tool, (j, slot, queue) => {
			const from = this.owners.get(queue)!.node.id, due = at + j.duration * 1000;
			j.worker = slot.node;
			traffic.dequeue(j.id, at);
			traffic.leg(this.packet(j), from, slot.node, at, at + hopMs);
			traffic.stay(this.packet(j), slot.node, at + hopMs, at + hopMs, due);
			this.wakes.at(due);
			return j.duration * 1000;
		});
		// A job refused at the door never reached the floor; its packet ends here.
		this.settleFloor(at);
	}
	/** A cable stays lit while the worker at its end runs a job. */
	private meter() {
		for (const slot of this.workers.slots)
			if (slot.job) this.traffic.count(this.owners.get(slot.owner!)!.node.id + '>' + slot.node);
		this.traffic.roll();
	}
	step(ms: number) {
		this.engine.advanceTo(ms + jobSampleMs);
	}
	apply() {}
	metrics() {
		const now = this.engine.now, slots = this.workers.slots.length;
		/** Deadlines are in seconds: from the start of the batch, or from the job's own arrival. */
		const finished = (kind: string, deadline = Infinity, relative = false) =>
			this.jobs.reduce(
				(n, j) => n + Number(j.kind === kind && j.done !== undefined && j.done / 1000 - (relative ? j.at : 0) <= deadline),
				0,
			);
		const customerMetrics: Record<string, number> = {
			'Previews by 6 s': finished('Preview', 6),
			'HD copies finished': finished('HD'),
			'Published renditions': this.published,
			'Urgent scans within 2 s': finished('urgent', 2, true),
			'Routine scans within 6 s': finished('routine', 6, true),
			'Orders shipped by 8 s': finished('ship', 8),
			'Premature shipments': this.early,
			'Settled writes': finished('write'),
			'Duplicate writes': this.duplicates,
			'Malformed jobs quarantined': this.jobs.filter((j) => j.failure === 'malformed' && j.terminal === 'Dead letter')
				.length,
		};
		const relevant = Object.fromEntries(
			this.batch.targets.filter((t) => t.metric in customerMetrics).map((t) => [t.metric, customerMetrics[t.metric]]),
		);
		return {
			...relevant,
			'Installed lease ($/hr)': lease(this.board),
			'Jobs offered': this.jobs.reduce((n, j) => n + Number(j.at * 1000 < now), 0),
			'Jobs finished': this.jobs.filter((j) => j.done !== undefined).length,
			'Worker utilization (%)': Math.round((100 * this.workers.workedBy(now)) / Math.max(jobSampleMs, now * slots)),
		};
	}
	evidence() {
		const unserved = this.jobs.find(j =>
			j.done === undefined && j.terminal !== 'Ingress offline' &&
			!(j.failure === 'malformed' && j.terminal === 'Dead letter'));
		let issue: string | undefined;
		if (unserved?.terminal) issue = unserved.kind + ' · ' + unserved.terminal;
		else if (unserved && !this.sources.length) issue = 'No queue could receive the jobs from public ingress.';
		else if (unserved && !unserved.queue) issue = 'A ' + unserved.kind + ' job was still waiting for admission at close.';
		else if (unserved && !this.workers.slots.some(slot => this.tools.get(slot.node)!.tool === unserved.consumer &&
			slot.sources.some(queue => this.owners.get(queue)!.node.id === unserved.queue))) issue = 'No compatible worker could take the queued ' + unserved.kind + ' job.';
		else if (unserved) issue = 'A ' + unserved.kind + ' job was still unfinished when the run ended.';
		return [
			{
				title: 'Delivery trace',
				columns: ['Job', 'Key', 'Queue', 'Attempts', 'Outcome'],
				issue,
				rows: this.jobs.map((j) => [
					j.kind,
					String(j.key + 1),
					j.queue ?? '—',
					String(j.attempts),
					j.terminal ?? (j.done !== undefined ? j.done / 1000 + ' s' : (j.worker ?? 'Waiting')),
				]),
			},
		];
	}
	floor() {
		const depth = new Map<string, number>(),
			active = new Map<string, string>();
		for (const j of this.jobs)
			if (j.queue && !j.terminal && j.done === undefined) {
				if (j.worker) active.set(j.worker, j.kind);
				else depth.set(j.queue, (depth.get(j.queue) ?? 0) + 1);
			}
		return {
			board: this.board,
			flow: this.traffic.flow,
			replyFlow: this.traffic.replyFlow,
			traffic: this.traffic,
			queue: (n: Installed) => depth.get(n.id) ?? 0,
			condition: (id: string) => active.get(id) ?? '',
		};
	}
}
