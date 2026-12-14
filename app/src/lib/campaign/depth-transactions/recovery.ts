import type { Installation, Installed } from '../equipment';
import { Engine } from '../../game/engine/engine';
import { Wakes } from '../../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../../game/resources/broker';
import { WorkerSlots, type WorkerSlot } from '../../game/resources/workers';
import { messageHopMs as hopMs } from '../../game/traffic';
import { fifo } from '../../game/work-queue';
import type { PlayableModel } from '../runtime';
import type { RunEvidence } from '../../game/model-run';
import { missingPath } from '../simulation-profile';
import { InstalledGraph } from '../workshop-design';

/** Something that goes wrong during a batch. Times are simulated ms. */
type Fault =
	| { readonly kind: 'exit-before-write'; readonly job: string; readonly attempt: number }
	| { readonly kind: 'exit-after-commit'; readonly job: string; readonly attempt: number }
	| { readonly kind: 'store-offline'; readonly job: string; readonly until: number };
/** A batch of customer changes and what goes wrong while it is delivered. */
interface Batch {
	/** When each valid change is submitted. */
	readonly arrivals: readonly number[];
	/** Changes whose payload no consumer can decode, submitted after the valid ones. */
	readonly malformed: number;
	readonly faults: readonly Fault[];
	/** A consumer works on one delivery for this long. */
	readonly serviceMs: number;
	/** No delivery starts from here on. */
	readonly closeMs: number;
	/** The redelivery rules, where the floor has no dial for them. */
	readonly fixed?: { readonly deliveries: number; readonly retryMs: number };
}
const exits: readonly Fault[] = [
	{ kind: 'exit-before-write', job: 'change-1', attempt: 1 },
	{ kind: 'exit-after-commit', job: 'change-2', attempt: 1 },
];
const submitted = [0, 0, 0, 1000, 1000, 1000];
/** Two consumers exit mid-delivery. The queue redelivers up to three times, a second apart. */
const workerExits: Batch = { arrivals: submitted, malformed: 0, faults: exits, serviceMs: 1000, closeMs: 12_000,
	fixed: { deliveries: 3, retryMs: 1000 } };
/** The same exits, a shard that is away until 6 s and one malformed job. The queue's dials set the redelivery rules. */
const shardRecovery: Batch = { arrivals: submitted, malformed: 1, serviceMs: 1000, closeMs: 12_000,
	faults: [...exits, { kind: 'store-offline', job: 'change-3', until: 6000 }] };

type Slot = WorkerSlot<Operation, BrokerQueue<Operation>>;
interface Broker {
	node: Installed;
	queue: BrokerQueue<Operation>;
	/** The consumer processes wired to this queue, in the order it offers them deliveries. */
	consumers: Slot[];
	retryMs: number;
}
interface Operation extends Delivery {
	readonly key: string;
	readonly index: number;
	readonly broker: Broker;
	readonly malformed: boolean;
	/** The broker has let go of it, at handoff or once the consumer confirmed the commit. */
	acked: boolean;
	effects: number;
	worker?: Slot;
	store?: Installed;
}
interface Receipt { at: number; job: string; attempt: number; worker: string; store: string; event: string }
const brokerState = { waiting: 'queued', working: 'working', lost: 'lost', done: 'settled', dead: 'quarantined' } as const;
const round = { kind: 'round' } as const;
const sampleMs = 1000;

/**
 * Customer changes travelling from Node.js through RabbitMQ to Celery consumers and into PostgreSQL, while
 * consumers exit and a shard is away. The queue pushes each due delivery to its next free consumer, so a
 * redelivery reaches a different process than the attempt before it.
 */
export function recoverWrites(board: Installation, quarantine: boolean): PlayableModel {
	const batch = quarantine ? shardRecovery : workerExits;
	const graph = new InstalledGraph(board);
	const app = graph.receiver('app');
	if (!app) return missingPath('No customer operation reached Node.js.');
	const workers = new WorkerSlots<Operation, BrokerQueue<Operation>>();
	const stores = new Map<string, readonly Installed[]>();
	const brokers: Broker[] = graph.outputsOf(app).filter(node => node.tool === 'queue').map(node => ({
		node, consumers: [],
		retryMs: batch.fixed?.retryMs ?? Number(node.settings.retrySpacing ?? 0) * 1000,
		queue: new BrokerQueue<Operation>({
			capacity: Infinity, policy: fifo,
			ack: (node.settings.ack ?? 'On handoff') === 'On handoff' ? 'handoff' : 'commit',
			deliveries: batch.fixed?.deliveries ?? Number(node.settings.deliveries ?? 6),
		}),
	}));
	// A consumer's processes serve every queue wired to it.
	for (const worker of board.nodes) {
		if (worker.tool !== 'worker') continue;
		const sources = brokers.filter(broker => graph.outputsOf(broker.node).some(node => node.id === worker.id));
		if (!sources.length) continue;
		workers.add(worker.id, sources.map(broker => broker.queue), worker.level);
		stores.set(worker.id, graph.outputsOf(worker).filter(node => node.tool === 'db'));
	}
	for (const broker of brokers)
		for (const worker of graph.outputsOf(broker.node))
			for (const slot of workers.slots) if (slot.node === worker.id) broker.consumers.push(slot);
	if (!brokers.length || brokers.some(broker => !broker.consumers.length))
		return missingPath('A submitted change has no delivery path from Node.js through RabbitMQ to a Celery consumer.');
	const arrivals = [...batch.arrivals, ...Array.from({ length: batch.malformed }, () => batch.arrivals.at(-1) ?? 0)];
	const operations: Operation[] = arrivals.map((eligible, index) => ({
		id: index + 1, kind: 'change', key: 'change-' + (index + 1), index, broker: brokers[index % brokers.length],
		eligible, attempts: 0, state: 'waiting', malformed: index >= batch.arrivals.length, acked: false, effects: 0,
	}));
	for (const job of operations) job.broker.queue.admit(job);
	const committed = new Map<string, Set<string>>();
	const history: Receipt[] = [];
	const due: Operation[] = [];
	const engine: Engine<typeof round> = new Engine<typeof round>({
		open: () => undefined,
		close: () => engine.traffic.roll(),
		handle: at => play(at),
	}, 7143, { intervalMs: sampleMs });
	const traffic = engine.traffic;
	const wakes = new Wakes(at => engine.schedule(at, round));
	for (const job of operations) wakes.at(job.eligible);
	const packet = (job: Operation) => ({ id: job.id, kind: 'job' as const, key: job.key });
	const fault = <K extends Fault['kind']>(kind: K, job: Operation) =>
		batch.faults.find((f): f is Extract<Fault, { kind: K }> => f.kind === kind && f.job === job.key);
	let suppressed = 0;
	/** The job crosses from `a` to `b` at `at`. */
	const bump = (job: Operation, a: string, b: string, at: number, reply = false) => {
		traffic.leg(packet(job), a, b, at, at + hopMs, reply);
		if (reply) traffic.countReply(a + '>' + b);
		else traffic.count(a + '>' + b);
	};
	function record(job: Operation, event: string, at: number) {
		history.push({ at: at / 1000, job: job.key, attempt: job.attempts,
			worker: job.worker ? job.worker.node + '/' + (job.worker.index + 1) : '—', store: job.store?.id ?? '—', event });
	}
	/** The attempt ended without the broker hearing a confirmation. */
	function retry(job: Operation, cause: string, at: number) {
		record(job, cause, at);
		const outcome = job.broker.queue.fail(job, at + job.broker.retryMs);
		if (outcome === 'retry') {
			if (job.eligible > at) wakes.at(job.eligible);
			return;
		}
		traffic.end(job.id, at, true);
		record(job, outcome === 'lost' ? 'Broker already acknowledged. No redelivery.' : 'Quarantined after ' + job.attempts + ' attempts.', at);
	}
	function finish(job: Operation, at: number) {
		if (fault('exit-before-write', job)?.attempt === job.attempts) return retry(job, 'Consumer exited before writing.', at);
		if (!job.store || !job.worker) return retry(job, 'No route from this consumer to PostgreSQL.', at);
		if (job.malformed) return retry(job, 'Payload cannot be decoded.', at);
		const offline = fault('store-offline', job);
		if (offline && at < offline.until) return retry(job, 'Customer shard offline until ' + offline.until / 1000 + ' s.', at);
		bump(job, job.worker.node, job.store.id, at);
		let keys = committed.get(job.store.id);
		if (!keys) { keys = new Set<string>(); committed.set(job.store.id, keys); }
		if (keys.has(job.key) && job.store.settings.dedup === 'Reuse receipt') {
			suppressed++;
			record(job, 'Reused durable receipt for ' + job.key + '.', at);
		} else {
			keys.add(job.key); job.effects++;
			record(job, 'Committed durable effect #' + job.effects + ' for ' + job.key + '.', at);
		}
		if (fault('exit-after-commit', job)?.attempt === job.attempts)
			return retry(job, 'Consumer exited after commit, before final acknowledgement.', at);
		job.broker.queue.settle(job);
		job.acked = true;
		record(job, 'Broker acknowledged committed operation.', at);
		bump(job, job.worker.node, job.store.id, at, true);
		traffic.end(job.id, at, false);
	}
	function deliver(job: Operation, slot: Slot, at: number) {
		const outputs = stores.get(slot.node) ?? [];
		job.worker = slot;
		// A redelivery goes to the next store in turn, as it goes to the next consumer.
		job.store = outputs[(job.index + job.attempts - 1) % Math.max(1, outputs.length)];
		traffic.dequeue(job.id, at);
		bump(job, job.broker.node.id, slot.node, at);
		traffic.stay(packet(job), slot.node, at + hopMs, at + hopMs, slot.due);
		if (job.broker.queue.rules.ack === 'handoff') job.acked = true;
		record(job, job.acked ? 'Delivered and acknowledged on handoff.' : 'Delivered. Acknowledgement pending commit.', at);
		wakes.at(slot.due);
	}
	/** Everything due at `at`: attempts that end, in the order the changes were submitted, then deliveries. */
	function play(at: number) {
		wakes.begin(at);
		due.length = 0;
		workers.finish(at, job => due.push(job));
		due.sort((a, b) => a.index - b.index);
		for (const job of due) finish(job, at);
		if (at < batch.closeMs) for (const broker of brokers) broker.queue.push(at,
			job => workers.place(broker.consumers, job.index + job.attempts, job, broker.queue, at, batch.serviceMs),
			(job, slot) => deliver(job, slot, at));
		for (const job of operations) if (job.state === 'waiting') traffic.enqueue(packet(job), job.broker.node.id, at);
	}
	return {
		planned: batch.faults.flatMap(f => f.kind === 'store-offline' ? [{at:f.until/1000,label:'Store recovers'}] : []),
		advanceTo(ms) { engine.advanceTo(ms); },
		floor: () => ({ board, flow: traffic.flow, replyFlow: traffic.replyFlow, traffic, condition: () => '',
			queue: node => operations.filter(job => job.broker.node.id === node.id && job.state === 'waiting').length }),
		metrics() {
			return {
				'Settled valid changes': operations.filter(job => !job.malformed && job.effects > 0 && job.acked).length,
				'Duplicate writes': operations.reduce((sum, job) => sum + Math.max(0, job.effects - 1), 0),
				...(quarantine ? {
					'Valid jobs quarantined': operations.filter(job => !job.malformed && job.state === 'dead').length,
					'Malformed job quarantined': Number(operations.some(job => job.malformed && job.state === 'dead')),
				} : {}),
				'Retries suppressed by receipt': suppressed,
				'Delivery attempts': operations.reduce((sum, job) => sum + job.attempts, 0),
			};
		},
		visuals: () => history.slice(-1).map(row => ({ label: row.job + ' · ' + row.worker, detail: row.event })),
		evidence(): RunEvidence[] {
			const failed = operations.find(job => !job.malformed && !(job.acked && job.effects === 1))
				?? operations.find(job => job.malformed && job.state !== 'dead');
			const detail = failed && (failed.effects > 1 ? history.find(row => row.job === failed.key && row.event.includes('effect #2'))
				: history.filter(row => row.job === failed.key).at(-1));
			const issue = failed && failed.key + ' · ' + (detail ? detail.at + ' s · ' + detail.worker + ' · ' + detail.event : 'No delivery before the deadline.')
				+ ' Durable effects ' + failed.effects + ', broker state ' + brokerState[failed.state] + '.';
			const rows = detail ? [detail, ...history.filter(row => row !== detail)] : history;
			return [{ title: 'Recovery by customer operation', issue,
				columns: ['Operation', 'Attempt', 'Time', 'Celery process', 'Destination', 'Event'],
				rows: rows.map(row => [row.job, String(row.attempt), row.at + ' s', row.worker, row.store, row.event]) }];
		},
	};
}
