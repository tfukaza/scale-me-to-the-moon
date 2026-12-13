import type { Installation, Installed } from '../equipment';
import { messageHopMs as hopMs, Traffic } from '../../game/traffic';
import type { SimulationComponent } from '../runtime';
import type { RunEvidence } from '../../game/runtime';
import { missingPath } from '../simulation-profile';
import { InstalledGraph } from '../workshop-design';

interface Consumer {
	worker: Installed;
	slot: number;
	stores: readonly Installed[];
	busyUntil: number;
}
interface Broker { queue: Installed; consumers: Consumer[] }
interface Operation {
	id: string;
	broker: Broker;
	eligible: number;
	attempts: number;
	malformed: boolean;
	state: 'queued' | 'working' | 'lost' | 'settled' | 'quarantined';
	acked: boolean;
	effects: number;
	worker?: Consumer;
	store?: Installed;
}
interface Receipt { at: number; job: string; attempt: number; worker: string; store: string; event: string }
const endTime = 12;
const validCount = 6;

export function recoverWrites(board: Installation, quarantine: boolean): SimulationComponent<string> {
	const graph = new InstalledGraph(board);
	const app = graph.receiver('app');
	if (!app) return missingPath('No customer operation reached Node.js.');
	const brokers: Broker[] = graph.outputsOf(app).filter(node => node.tool === 'queue').map(queue => ({
		queue, consumers: graph.outputsOf(queue).filter(node => node.tool === 'worker').flatMap(worker =>
			Array.from({ length: worker.level }, (_, slot) => ({ worker, slot, busyUntil: -1, stores: graph.outputsOf(worker).filter(node => node.tool === 'db') }))),
	}));
	if (!brokers.length || brokers.some(broker => !broker.consumers.length))
		return missingPath('A submitted change has no delivery path from Node.js through RabbitMQ to a Celery consumer.');
	const operations: Operation[] = Array.from({ length: validCount + Number(quarantine) }, (_, i) => ({
		id: 'change-' + (i + 1), broker: brokers[i % brokers.length], eligible: i < 3 ? 0 : 1,
		attempts: 0, malformed: i === validCount, state: 'queued', acked: false, effects: 0,
	}));
	const committed = new Map<string, Set<string>>();
	const history: Receipt[] = [];
	const traffic = new Traffic();
	const packet = (job: Operation) => ({ id: operations.indexOf(job) + 1, kind: 'job' as const, key: job.id });
	let now = 0;
	let suppressed = 0;
	/** The job crosses from `a` to `b` now. */
	const bump = (job: Operation, a: Installed, b: Installed, reply = false) => {
		const at = now * 1000;
		traffic.leg(packet(job), a.id, b.id, at, at + hopMs, reply);
		if (reply) traffic.countReply(a.id + '>' + b.id);
		else traffic.count(a.id + '>' + b.id);
	};
	function record(job: Operation, event: string) {
		history.push({ at: now, job: job.id, attempt: job.attempts, worker: job.worker ? job.worker.worker.id + '/' + (job.worker.slot + 1) : '—',
			store: job.store?.id ?? '—', event });
	}
	function retry(job: Operation, cause: string) {
		record(job, cause);
		if (job.acked) {
			job.state = 'lost';
			traffic.end(packet(job).id, now * 1000, true);
			record(job, 'Broker already acknowledged. No redelivery.');
			return;
		}
		const max = quarantine ? Number(job.broker.queue.settings.deliveries ?? 6) : 3;
		if (job.attempts >= max) {
			job.state = 'quarantined';
			traffic.end(packet(job).id, now * 1000, true);
			record(job, 'Quarantined after ' + job.attempts + ' attempts.');
			return;
		}
		const delay = quarantine ? Number(job.broker.queue.settings.retrySpacing ?? 0) : 1;
		job.state = 'queued';
		job.eligible = now + delay;
	}
	function finish(job: Operation) {
		if (job.id === 'change-1' && job.attempts === 1) { retry(job, 'Consumer exited before writing.'); return; }
		if (!job.store || !job.worker) { retry(job, 'No route from this consumer to PostgreSQL.'); return; }
		if (job.malformed) { retry(job, 'Payload cannot be decoded.'); return; }
		if (quarantine && job.id === 'change-3' && now < 6) { retry(job, 'Customer shard offline until 6 s.'); return; }
		bump(job, job.worker.worker, job.store);
		let keys = committed.get(job.store.id);
		if (!keys) { keys = new Set<string>(); committed.set(job.store.id, keys); }
		if (keys.has(job.id) && job.store.settings.dedup === 'Reuse receipt') {
			suppressed++;
			record(job, 'Reused durable receipt for ' + job.id + '.');
		} else {
			keys.add(job.id); job.effects++;
			record(job, 'Committed durable effect #' + job.effects + ' for ' + job.id + '.');
		}
		if (job.id === 'change-2' && job.attempts === 1) { retry(job, 'Consumer exited after commit, before final acknowledgement.'); return; }
		job.state = 'settled';
		job.acked = true;
		record(job, 'Broker acknowledged committed operation.');
		bump(job, job.worker.worker, job.store, true);
		traffic.end(packet(job).id, now * 1000, false);
	}
	function dispatch(job: Operation, index: number) {
		const { consumers, queue } = job.broker;
		for (let offset = 0; offset < consumers.length; offset++) {
			const consumer = consumers[(index + job.attempts + offset) % consumers.length];
			if (consumer.busyUntil > now) continue;
			job.worker = consumer;
			job.store = consumer.stores[(index + job.attempts) % Math.max(1, consumer.stores.length)];
			job.attempts++;
			job.state = 'working';
			consumer.busyUntil = now + 1;
			traffic.dequeue(packet(job).id, now * 1000);
			bump(job, queue, consumer.worker);
			traffic.stay(packet(job), consumer.worker.id, now * 1000 + hopMs, now * 1000 + hopMs, consumer.busyUntil * 1000);
			if ((queue.settings.ack ?? 'On handoff') === 'On handoff') job.acked = true;
			record(job, job.acked ? 'Delivered and acknowledged on handoff.' : 'Delivered. Acknowledgement pending commit.');
			return;
		}
	}
	return {
		apply() {}, step(ms) {
			now = Math.floor(ms / 1000);
			for (const job of operations) if (job.state === 'working' && job.worker!.busyUntil <= now) finish(job);
			if (now < endTime) for (let i = 0; i < operations.length; i++) {
				const job = operations[i];
				if (job.state === 'queued' && job.eligible <= now) dispatch(job, i);
			}
			for (const job of operations) if (job.state === 'queued') traffic.enqueue(packet(job), job.broker.queue.id, ms);
			traffic.advance(ms);
			traffic.roll();
		},
		floor: () => ({ board, flow: traffic.flow, replyFlow: traffic.replyFlow, traffic, condition: () => '', queue: node => operations.filter(job => job.broker.queue.id === node.id && job.state === 'queued').length }),
		metrics() {
			return {
				'Settled valid changes': operations.filter(job => !job.malformed && job.effects > 0 && job.acked).length,
				'Duplicate writes': operations.reduce((sum, job) => sum + Math.max(0, job.effects - 1), 0),
				...(quarantine ? {
					'Valid jobs quarantined': operations.filter(job => !job.malformed && job.state === 'quarantined').length,
					'Malformed job quarantined': Number(operations.some(job => job.malformed && job.state === 'quarantined')),
				} : {}),
				'Retries suppressed by receipt': suppressed,
				'Delivery attempts': operations.reduce((sum, job) => sum + job.attempts, 0),
			};
		},
		visuals: () => history.slice(-1).map(row => ({ label: row.job + ' · ' + row.worker, detail: row.event })),
		evidence(): RunEvidence[] {
			const failed = operations.find(job => !job.malformed && !(job.acked && job.effects === 1))
				?? operations.find(job => job.malformed && job.state !== 'quarantined');
			const detail = failed && (failed.effects > 1 ? history.find(row => row.job === failed.id && row.event.includes('effect #2'))
				: history.filter(row => row.job === failed.id).at(-1));
			const issue = failed && failed.id + ' · ' + (detail ? detail.at + ' s · ' + detail.worker + ' · ' + detail.event : 'No delivery before the deadline.')
				+ ' Durable effects ' + failed.effects + ', broker state ' + failed.state + '.';
			const rows = detail ? [detail, ...history.filter(row => row !== detail)] : history;
			return [{ title: 'Recovery by customer operation', issue,
				columns: ['Operation', 'Attempt', 'Time', 'Celery process', 'Destination', 'Event'],
				rows: rows.map(row => [row.job, String(row.attempt), row.at + ' s', row.worker, row.store, row.event]) }];
		},
	};
}
