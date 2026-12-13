import { canDispatch, WorkDispatcher, type DispatchPolicy } from '../game/work-queue';
import { messageHopMs as hopMs, Traffic } from '../game/traffic';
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
interface Delivery extends Job {
	id: number;
	attempts: number;
	eligible: number;
	done?: number;
	queue?: string;
	worker?: string;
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
	scheduler: WorkDispatcher;
	waiting: Delivery[];
	active: Set<number>;
	policy: DispatchPolicy;
}
interface Slot {
	node: Installed;
	brokers: Broker[];
	job?: Delivery;
	due: number;
	owner?: Broker;
}
export class JobNetwork implements SimulationComponent<string> {
	private readonly jobs: Delivery[];
	private readonly brokers = new Map<string, Broker>();
	private readonly slots: Slot[] = [];
	private readonly outputs = new Map<string, Installed[]>();
	private readonly sources: Broker[] = [];
	private readonly records = new Map<string, Set<number>>();
	private readonly reserved = new Set<number>();
	/** Every job as it waits in a queue, crosses to a worker and runs there. */
	readonly traffic = new Traffic();
	private readonly gone = new Set<number>();
	private cursor = 0;
	private duplicates = 0;
	private early = 0;
	private published = 0;
	private busySeconds = 0;
	private elapsed = 0;
	constructor(
		private readonly board: Installation,
		private readonly batch: Batch,
	) {
		this.jobs = batch.jobs.map((j, id) => ({ ...j, id, attempts: 0, eligible: j.at }));
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		for (const [from, to] of board.links) {
			const node = nodes.get(to);
			if (!node) continue;
			const targets = this.outputs.get(from) ?? [];
			targets.push(node);
			this.outputs.set(from, targets);
		}
		for (const n of board.nodes)
			if (n.tool === 'queue')
				this.brokers.set(n.id, {
					node: n,
					scheduler: new WorkDispatcher(),
					waiting: [],
					active: new Set(),
					policy: dispatchPolicy(n.settings),
				});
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
				const brokers = [...this.brokers.values()].filter((b) => this.outputs.get(b.node.id)?.includes(n));
				for (let i = 0; i < n.level; i++) this.slots.push({ node: n, brokers, due: 0 });
			}
	}
	private finish(slot: Slot, now: number) {
		const j = slot.job!,
			broker = slot.owner!;
		j.worker = undefined;
		slot.job = undefined;
		const destination = this.outputs.get(slot.node.id);
		const at = now * 1000;
		this.traffic.leg(this.packet(j), broker.node.id, slot.node.id, at, at + hopMs, true);
		this.traffic.countReply(broker.node.id + '>' + slot.node.id);
		const store = j.effect === 'commit' ? destination?.find((n) => n.tool === 'db' || n.tool === 'mysql')
			: j.effect === 'publish' ? destination?.find((n) => n.tool === 'object') : undefined;
		if (store) this.traffic.leg(this.packet(j), slot.node.id, store.id, at, at + hopMs);
		const ackEarly = broker.node.settings.ack !== 'After commit';
		if (j.effect === 'commit') {
			const store = destination?.find((n) => n.tool === 'db' || n.tool === 'mysql');
			const wrote = store && j.failure !== 'malformed' && !(j.failure === 'before-write' && j.attempts === 1);
			if (wrote) {
				const keys = this.records.get(store.id) ?? new Set();
				if (keys.has(j.key) && store.settings.dedup !== 'Reuse receipt') this.duplicates++;
				keys.add(j.key);
				this.records.set(store.id, keys);
			}
			if (!wrote || (j.failure === 'lost-ack' && j.attempts === 1 && !ackEarly)) {
				if (ackEarly) j.terminal = 'Lost after handoff';
				else if (j.attempts >= Number(broker.node.settings.deliveries ?? 3)) j.terminal = 'Dead letter';
				else j.eligible = now + 2;
				return;
			}
		}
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
		j.done = now;
	}
	private packet(j: Delivery) {
		return { id: j.id, kind: 'job' as const, key: j.key };
	}
	step(ms: number) {
		const now = ms / 1000;
		for (const slot of this.slots) if (slot.job && slot.due <= now) this.finish(slot, now);
		// A retried job is back in its queue, and a job that ended badly leaves the floor.
		for (const j of this.jobs) {
			if (j.terminal) {
				if (this.gone.has(j.id)) continue;
				this.gone.add(j.id);
				this.traffic.end(j.id, ms, true);
			} else if (j.queue && !j.worker && j.done === undefined) this.traffic.enqueue(this.packet(j), j.queue, ms);
		}
		for (const j of this.jobs)
			if (!j.queue && !j.terminal && j.eligible <= now) {
				const outage = this.batch.ingressOutage;
				if (outage && now >= outage.from && now < outage.until) {
					j.terminal = 'Ingress offline';
					continue;
				}
				const broker = this.sources.length ? this.sources[this.cursor++ % this.sources.length] : undefined;
				if (broker) {
					const waiting = broker.waiting.reduce(
						(n, item) => n + Number(!item.worker && item.done === undefined && !item.terminal),
						0,
					);
					if (waiting >= Number(broker.node.settings.capacity ?? 16)) {
						if (broker.node.settings.overflow === 'Retry admission') j.eligible = now + 1;
						else j.terminal = 'Queue full';
						continue;
					}
					j.queue = broker.node.id;
					broker.waiting.push(j);
					this.traffic.enqueue(this.packet(j), broker.node.id, ms);
				} else j.terminal = 'No connected queue';
			}
		for (const broker of this.brokers.values()) broker.active.clear();
		for (const slot of this.slots) if (slot.job) slot.owner!.active.add(slot.job.key);
		for (const slot of this.slots) {
			if (!slot.job)
				for (const broker of slot.brokers) {
					const j = broker.scheduler.take(
						broker.waiting,
						broker.policy,
						(item) =>
							item.consumer === slot.node.tool &&
							item.worker === undefined &&
							item.done === undefined &&
							!item.terminal &&
							item.eligible <= now &&
							canDispatch(broker.policy.ordering, item.key, broker.active),
						(item) => item.kind,
						(item) => (item.done === undefined && !item.terminal ? item.key : undefined),
					);
					if (!j) continue;
					j.attempts++;
					j.worker = slot.node.id;
					slot.owner = broker;
					slot.job = j;
					slot.due = now + j.duration;
					this.traffic.dequeue(j.id, ms);
					this.traffic.leg(this.packet(j), broker.node.id, slot.node.id, ms, ms + hopMs);
					this.traffic.stay(this.packet(j), slot.node.id, ms + hopMs, ms + hopMs, slot.due * 1000);
					broker.active.add(j.key);
					break;
				}
			if (slot.job) {
				this.busySeconds += 0.25;
				this.traffic.count(slot.owner!.node.id + '>' + slot.node.id);
			}
		}
		this.elapsed = now;
		this.traffic.advance(ms);
		this.traffic.roll();
	}
	apply() {}
	metrics() {
		const finished = (kind: string, deadline = Infinity, relative = false) =>
			this.jobs.reduce(
				(n, j) => n + Number(j.kind === kind && j.done !== undefined && j.done - (relative ? j.at : 0) <= deadline),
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
			'Jobs offered': this.jobs.reduce((n, j) => n + Number(j.at <= this.elapsed), 0),
			'Jobs finished': this.jobs.filter((j) => j.done !== undefined).length,
			'Worker utilization (%)': Math.round(
				(100 * this.busySeconds) / Math.max(0.25, (this.elapsed + 0.25) * this.slots.length),
			),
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
		else if (unserved && !this.slots.some(slot => slot.node.tool === unserved.consumer && slot.brokers.some(broker =>
			broker.node.id === unserved.queue))) issue = 'No compatible worker could take the queued ' + unserved.kind + ' job.';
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
					j.terminal ?? (j.done !== undefined ? j.done + ' s' : (j.worker ?? 'Waiting')),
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
