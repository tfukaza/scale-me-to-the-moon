import { chapters } from './chapters';
import { deliveryGroup, type Confirmation } from './order-operations';
import { recordEffect, ConfirmationJoin, Continuations } from '../game/resources/workflow';
import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { QueueLine, BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots, type WorkerSlot } from '../game/resources/workers';
import type { DispatchPolicy } from '../game/work-queue';
import { messageHopMs as hopMs } from '../game/traffic';
import type { PlayableModel, Target } from './runtime';
import { lease, type Installation, type Installed } from './equipment';

interface Job {
	unavailable?: boolean;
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
	order: number;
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
	coordination?: 'dependency' | 'group' | 'join';
	confirmations?: Confirmation[];
	restart?: number;
	ingressOutage?: { from: number; until: number };
	opening?: number;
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
		opening: 6,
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
			{ ...films[5], effect: 'publish' },
		],
		ingressOutage: { from: 2, until: 10 },
		end: 6,
		brief:
			'Public ingress goes offline at 2 s. Publish both accepted HD films by 6 s for at most $24/hr. A late upload arrives during the outage.',
		targets: [target('Published renditions', 2), target('Installed lease ($/hr)', 24, true)],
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
	'task-chain': {
		coordination: 'dependency',
		jobs: Array.from({ length: 4 }, (_, i): Job[] => [
			{ ...job('reserve', i, 3), effect: 'reserve', unavailable: i === 3 },
			{ ...job('ship', i, 1), effect: 'ship', unavailable: i === 3 },
		]).flat(),
		end: 16,
		brief: 'Reserve before shipping. Ship the three available orders by 8 s. Never ship unavailable stock.',
		targets: [target('Orders shipped by 8 s', 3), target('Premature shipments', 0, true), target('Unavailable shipments', 0, true)],
	},
	'keyed-order': {
		coordination: 'group',
		jobs: Array.from({ length: 3 }, (_, i): Job[] => [
			{ ...job('update', i, 3, i), effect: 'reserve' },
			{ ...job('print', i, 1, i + 0.25), effect: 'ship' },
		]).flat(),
		end: 12,
		brief: 'Each address change arrives before its print request. Print three correct labels by 8 s with no old addresses.',
		targets: [target('Correct labels by 8 s', 3), target('Old addresses printed', 0, true)],
	},
	'order-recovery': {
		coordination: 'join', restart: 5,
		confirmations: [[0,1],[2,6],[7,3],[8,9]].flatMap(([payment, stock], key): Confirmation[] => [
			{ key, field: 'Payment', at: payment }, { key, field: 'Stock', at: stock },
		]),
		jobs: Array.from({ length: 4 }, (_, key) => job('ship', key, 1)),
		end: 12,
		brief: 'Match payment and stock by order. Ship all four by 11 s, only after both confirmations. The graded replay restarts Node.js at 5 s.',
		targets: [target('Orders shipped by 11 s', 4), target('Missing prerequisites', 0, true)],
	},
	'idempotent-writes': {
		jobs: Array.from({ length: 7 }, (_, i) => ({
			...job('write', i, 1),
			effect: 'commit',
			failure: i === 0 ? 'before-write' : i === 1 ? 'lost-ack' : i === 2 ? 'malformed' : undefined,
		})),
		end: 12,
		brief:
			'Your shop awards loyalty points after checkout. You have 12 seconds to credit six valid orders exactly once each and set aside one malformed job.',
		targets: [
			target('Settled writes', 6),
			target('Duplicate writes', 0, true),
			target('Malformed jobs quarantined', 1),
		],
	},
};

// A scenario can switch simulation models between goals. For example, the
// recovery model still consumes broker deliveries after the first points run.
const brokeredGoals = new Set(chapters
	.filter(chapter => chapter.workloads.some(goal => batches[goal]) || chapter.id === 'worker-recovery')
	.flatMap(chapter => chapter.workloads));
export function brokerIssue(workload: string, from: Installed, to: Installed): string {
	if (!brokeredGoals.has(workload) || to.tool !== 'worker' || from.tool === 'queue') return '';
	const broker = batches[workload]?.coordination === 'group' ? 'Grouped FIFO' : 'RabbitMQ';
	return 'Celery takes tasks from a broker. Connect ' + from.label + ' to ' + broker + ', then ' + broker + ' to Celery.';
}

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
/** A lost acknowledgement or a crash is retried after this long, and a full queue is asked again after this long. */
const redeliveryMs = 2000, admissionRetryMs = 1000;
const round = { kind: 'round' } as const;

/**
 * Jobs travelling from public ingress into the queues wired to it, and from each queue to the workers wired to
 * that queue. Everything is exact: a job is admitted at the moment it arrives, a worker takes one the moment it
 * frees, and a retry comes due at its own moment, each as a round on the engine's clock.
 */
export class JobNetwork implements PlayableModel {
	private readonly jobs: Work[];
	private readonly lines = new Map<string, QueueLine>();
	private readonly refusedAt = new Map<string, number>();

	readLine(id: string) {
		return this.lines.get(id);
	}

	recentRefusal(id: string) {
		return this.engine.now - (this.refusedAt.get(id) ?? -Infinity) < 450;
	}

	private readonly brokers = new Map<string, Broker>();
	private readonly owners = new Map<BrokerQueue<Work>, Broker>();
	private readonly workers = new WorkerSlots<Work, BrokerQueue<Work>>();
	private readonly tools = new Map<string, Installed>();
	private readonly outputs = new Map<string, Installed[]>();
	private readonly sources: Broker[] = [];
	private readonly records = new Map<string, Set<number>>();
	private readonly join: ConfirmationJoin;
	private readonly dispatcher?: Installed;
	private readonly store?: Installed;
	private readonly continuations = new Continuations<Work>();
	private readonly confirmed = new Map<number, Set<string>>();
	private unavailable = 0;
	private readonly reserved = new Set<number>();
	private readonly gone = new Set<number>();
	private readonly engine: Engine<typeof round>;
	readonly planned;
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
		const app = board.nodes.find(n => n.tool === 'app' && board.nodes.some(f => f.tool === 'fiber' &&
			board.links.some(([a,b]) => a === f.id && b === n.id)));
		this.dispatcher = app;
		const policy = app?.settings;
		const chain = batch.coordination === 'dependency' && policy?.workflow === 'Celery chain';
		this.join = new ConfirmationJoin(policy?.tracking === 'PostgreSQL', ['Payment', 'Stock']);
		this.store = board.nodes.find(n => n.tool === 'db' && board.links.some(([a,b]) => a === app?.id && b === n.id));
		this.planned = batch.confirmations?.map(c => ({ at: c.at, label: c.field + ' · order ' + (c.key + 1) })) ??
			[...new Set(batch.jobs.map(job => job.at))].map(at => ({
				at, label: batch.coordination === 'dependency' ? 'Checkout' : batch.jobs.find(job => job.at === at)!.kind + ' arrivals',
			}));
		if (batch.restart !== undefined) this.planned.push({ at: batch.restart, label: 'Dispatcher restart' });
		if (batch.coordination) this.planned.sort((a,b) => a.at - b.at);
		if (batch.ingressOutage) this.planned.push({ at: batch.ingressOutage.from, label: 'Ingress offline' }, { at: batch.ingressOutage.until, label: 'Ingress restored' });
		if (batch.opening) this.planned.push({ at: batch.opening, label: 'Festival opens' });
		this.jobs = batch.jobs.map((j, id) => ({
			...j, id, order: j.key, attempts: 0, state: 'waiting',
			key: batch.coordination === 'group' ? deliveryGroup(policy?.groupBy ?? 'Job ID', j.key, id) : j.key,
			eligible: batch.confirmations ? Infinity : j.at * 1000,
		}));
		if (chain) for (const j of this.jobs) if (j.effect === 'ship') this.continuations.hold(j.order, j);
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
					policy: batch.coordination ? { discipline: 'fifo', preferred: '',
						ordering: batch.coordination === 'group' ? 'keyed' :
							policy?.workflow === 'One at a time' ? 'serial' : 'parallel' } : dispatchPolicy(n.settings),
					ack: batch.coordination === 'group' || n.settings.ack === 'After commit' ? 'commit' : 'handoff',
					deliveries: Number(n.settings.deliveries ?? 3),
				}) };
				this.brokers.set(n.id, broker);
				const line = new QueueLine();
				broker.queue.readLine(0, line);
				this.lines.set(n.id, line);
				this.owners.set(broker.queue, broker);
			}
		const ingress = board.nodes.filter((n) => n.tool === 'fiber');
		const visited = new Set(ingress.map((node) => node.id));
		for (let i = 0; i < ingress.length; i++)
			for (const target of this.outputs.get(ingress[i].id) ?? []) {
				if (visited.has(target.id)) continue;
				visited.add(target.id);
				const broker = this.brokers.get(target.id);
				if (broker) {
					if (!batch.coordination || ingress[i] === app) {
						this.sources.push(broker);
						const from = ingress[i].id;
						this.lines.get(target.id)!.intake = { from, cable: from + '>' + target.id };
					}
				}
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
		for (const j of this.jobs) if (Number.isFinite(j.eligible)) this.wakes.at(j.eligible);
		for (const c of batch.confirmations ?? []) {
			this.wakes.at(c.at * 1000);
			if (this.join.persistent) this.wakes.at(c.at * 1000 + 50);
		}
		if (batch.restart !== undefined) this.wakes.at(batch.restart * 1000);
	}
	private confirmations(at: number) {
		if (!this.batch.confirmations || !this.dispatcher) return;
		if (at === (this.batch.restart ?? -1) * 1000) this.join.restart();
		for (const c of this.batch.confirmations) {
			const job = this.jobs[c.key];
			const start = c.at * 1000;
			if (at === start) {
				const facts = this.confirmed.get(c.key) ?? new Set<string>();
				facts.add(c.field);
				this.confirmed.set(c.key, facts);
			}
			if (this.join.persistent) {
				if (!this.store) continue;
				if (at === start) this.traffic.leg({ id: this.jobs.length + c.key * 2 + Number(c.field === 'Stock'),
					kind: 'job', key: c.key }, this.dispatcher.id, this.store.id, start, start + 50);
				if (at !== start + 50) continue;
			} else if (at !== start) continue;
			if (this.join.commit(c)) job.eligible = at;
		}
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
				if (recordEffect(this.records, store.id, j.key, store.settings.dedup === 'Reuse receipt') === 'duplicate') this.duplicates++;
			}
			// A queue that let go at handoff never learns of a lost acknowledgement, so only a late one retries it.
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
		if (j.effect === 'reserve') {
			this.continuations.resolve(j.order, !j.unavailable, at);
			if (j.unavailable) { j.terminal = 'Out of stock'; return; }
			this.reserved.add(j.order);
		}
		if (this.batch.confirmations && this.confirmed.get(j.order)?.size !== 2) {
			this.early++;
			j.terminal = 'Missing prerequisite';
			return;
		}
		if (j.effect === 'ship' && j.unavailable) {
			this.unavailable++;
			j.terminal = 'Unavailable shipment';
			return;
		}
		if (j.effect === 'ship' && !this.reserved.has(j.order)) {
			this.early++;
			j.terminal = this.batch.coordination === 'group' ? 'Old address' : 'Reservation missing';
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
			this.refusedAt.set(broker.node.id, at);
			if (broker.node.settings.overflow === 'Retry admission') {
				j.eligible = at + admissionRetryMs;
				this.wakes.at(j.eligible);
			} else j.terminal = 'Queue full';
			return;
		}
		this.lines.get(broker.node.id)!.recordAdmission(at);
		j.queue = broker.node.id;
		this.traffic.enqueue(this.packet(j), broker.node.id, at);
	}
	/** Everything that falls due at `at`, in one order: work that ends, jobs that arrive, then free workers taking work. */
	private round(at: number) {
		const traffic = this.traffic;
		this.wakes.begin(at);
		this.confirmations(at);
		this.workers.finish(at, (j, slot, queue) => this.finish(j, slot, queue, at));
		this.settleFloor(at);
		for (const j of this.jobs) if (!j.queue && !j.terminal && j.eligible <= at) this.offer(j, at);
		this.workers.dispatch(at, (slot, j) => j.consumer === this.tools.get(slot.node)!.tool, (j, slot, queue) => {
			const from = this.owners.get(queue)!.node.id, due = at + j.duration * 1000;
			j.worker = slot.node;
			this.lines.get(from)!.recordDispatch(j.id, at);
			traffic.dequeue(j.id, at);
			traffic.leg(this.packet(j), from, slot.node, at, at + hopMs);
			traffic.stay(this.packet(j), slot.node, at + hopMs, at + hopMs, due);
			this.wakes.at(due);
			return j.duration * 1000;
		});
		// A job refused at the door never reached the floor; its packet ends here.
		this.settleFloor(at);
		for (const [id, broker] of this.brokers) broker.queue.readLine(at, this.lines.get(id)!);
	}
	/** A cable stays lit while the worker at its end runs a job. */
	private meter() {
		for (const slot of this.workers.slots)
			if (slot.job) this.traffic.count(this.owners.get(slot.owner!)!.node.id + '>' + slot.node);
		this.traffic.roll();
	}
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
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
			'Unavailable shipments': this.unavailable,
			'Correct labels by 8 s': finished('print', 8),
			'Old addresses printed': this.early,
			'Orders shipped by 11 s': finished('ship', 11),
			'Missing prerequisites': this.early,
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
			'Jobs offered': this.jobs.reduce((n, j) => n + Number(this.batch.coordination ? Boolean(j.queue) : j.at * 1000 < now), 0),
			'Jobs finished': this.jobs.filter((j) => j.done !== undefined).length,
			'Worker utilization (%)': Math.round((100 * this.workers.workedBy(now)) / Math.max(jobSampleMs, now * slots)),
		};
	}
	evidence() {
		if (this.batch.coordination) return this.orderEvidence();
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
	private progress(j: Work) {
		if (j.terminal) return j.terminal === 'Out of stock' ? 'Sold out' : j.terminal;
		if (j.done !== undefined) return j.effect === 'reserve' ? 'Done' : j.done / 1000 + ' s';
		if (j.worker) return 'Running';
		if (j.queue) return 'Queued';
		// A held continuation is outside the broker until its prerequisite succeeds.
		return Number.isFinite(j.eligible) ? 'Waiting' : 'Blocked';
	}
	private orderEvidence() {
		const join = this.batch.coordination === 'join', labels = this.batch.coordination === 'group';
		const prerequisites = new Map<number, string>();
		for (const job of this.jobs) if (job.effect === 'reserve') prerequisites.set(job.order, this.progress(job));
		const rows = this.jobs.filter(j => j.effect === 'ship' || join).map(j => {
			const result = this.progress(j);
			const id = String(j.order + 1);
			if (join) return [id, ...(['Payment','Stock'] as const).map(field =>
				this.join.has(j.order, field) ? 'Yes' : this.confirmed.get(j.order)?.has(field) ?
					(this.join.persistent && this.store ? 'Saving' : 'Missing') : 'Waiting'), result];
			const state = prerequisites.get(j.order) ?? 'Waiting';
			return labels ? [id, String(j.key + 1), state, result] : [id, state, result];
		});
		return [{ title: 'Order progress', columns: join ? ['Order','Payment','Stock','Shipment'] :
			labels ? ['Order','Group','Update','Label'] : ['Order','Reserve','Shipment'], rows,
			issue: !this.sources.length ? 'Connect Public fiber through Node.js to the broker.' :
				join && this.join.persistent && !this.store ? 'Connect Node.js to PostgreSQL.' : undefined }];
	}
	floor() {
		const depth = new Map<string, number>(),
			active = new Map<string, string>();
		const workLabels = this.batch.coordination ? new Map<string, string>() : undefined;
		for (const j of this.jobs)
			if (j.queue && !j.terminal && j.done === undefined) {
				if (!j.worker) {
					depth.set(j.queue, (depth.get(j.queue) ?? 0) + 1);
					continue;
				}
				active.set(j.worker, j.kind);
				if (workLabels) {
					// A broker can group by job or share one key across many orders.
					// Follow the original customer order even when the routing key changes.
					const label = j.kind + ' #' + (j.order + 1);
					const other = workLabels.get(j.worker);
					workLabels.set(j.worker, other ? other + ' · ' + label : label);
				}
			}
		return {
			board: this.board,
			workLabels,
			flow: this.traffic.flow,
			replyFlow: this.traffic.replyFlow,
			traffic: this.traffic,
			queue: (n: Installed) => depth.get(n.id) ?? 0,
			readLine: (id: string) => this.readLine(id),
			recentRefusal: (id: string) => this.recentRefusal(id),
			condition: (id: string) => active.get(id) ?? '',
		};
	}
}
