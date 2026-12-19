import { Engine } from '../game/engine/engine';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { Log } from '../game/resources/log';
import { WorkerSlots } from '../game/resources/workers';
import { fifo, type DispatchPolicy } from '../game/work-queue';
import type { RunVisual } from '../game/model-run';
import type { Activity } from './activity-history';
import { describeQueueDesign, queueContracts, queueScoreStage, type QueueDesign, type WriteOrder } from './queue-contracts';
import { countMetric, goalReading, timingMetrics, type Scorecard } from './scorecard';

type Status = 'waiting' | 'working' | 'retry' | 'complete' | 'rejected' | 'lost' | 'dead' | 'retained' | 'expired' | 'invalid';
type Kind = 'upload' | 'write' | 'reserve' | 'ship' | 'urgent' | 'routine' | 'event';
type Reader = 'history' | 'analytics';
const readerNames = { history: 'Live view', analytics: 'Audit view' } satisfies Record<Reader, string>;
const readers = ['history', 'analytics'] as const;
const auditStart = 12;
/** A delivery a worker never confirmed becomes visible again this long after it started; a refused one after `retryDelay`. */
const visibility = 4;
const retryDelay = 2;
const shippingDeadline = 8;
const round = { kind: 'round' } as const;

export const queueJobStatus: Record<Status, string> = {
	waiting: 'Waiting', working: 'In flight', retry: 'Awaiting retry', complete: 'Complete',
	rejected: 'Rejected', lost: 'Lost', dead: 'Dead letter', retained: 'Retained',
	expired: 'Expired', invalid: 'Invalid order',
};

interface TraceEvent {
	readonly at: number;
	readonly text: string;
}

/** A job on the trial's floor. Its `status` is what the player reads; the queue keeps its own delivery state. */
interface Job extends Delivery, WriteOrder {
	readonly offeredAt: number;
	readonly kind: Kind;
	readonly order?: number;
	readonly trace: TraceEvent[];
	status: Status;
	acceptedAt: number | null;
	completedAt: number | null;
	workerAcknowledgedAt?: number;
	quarantinedAt?: number;
	written: boolean;
	readMask: number;
}

export class QueueTrial {
	readonly design: Readonly<QueueDesign>;
	private readonly jobs = new Map<number, Job>();
	private readonly queue: BrokerQueue<Job>;
	private readonly workers = new WorkerSlots<Job, BrokerQueue<Job>>();
	private readonly log?: Log<Activity>;
	private readonly reserved = new Set<number>();
	private readonly readerCounts = { history: 0, analytics: 0 };
	private readonly depthHistory: number[] = [];
	private readonly ageHistory: number[] = [];
	/**
	 * The trial's clock. One round a second plays everything due at that second, and each second closes with a
	 * sample of the waiting line.
	 */
	private readonly engine: Engine<typeof round>;
	/** The second the trial last played. */
	private time = 0;
	private started = false;
	private readonly policy: DispatchPolicy;
	private nextReader: Reader = 'history';
	private duplicateWrites = 0;
	private suppressedWrites = 0;
	private redriveEnd?: number;

	constructor(design: QueueDesign, private readonly probe?: { role: string; count: 1 | 5 }) {
		this.engine = new Engine<typeof round>({
			open: () => undefined,
			close: () => this.sample(),
			handle: at => this.play(at),
		}, 7143);
		this.engine.schedule(0, round);
		this.design = { ...design };
		this.policy = design.dispatch ?? {
			...fifo, preferred: 'urgent',
			discipline: design.stage === 'priority' && design.policy !== 'arrival'
				? design.policy === 'weighted' ? 'weighted' : 'strict' : 'fifo',
			ordering: design.stage === 'order' && design.policy !== 'parallel'
				? design.policy === 'keyed' ? 'keyed' : 'serial' : 'parallel',
		};
		// Admission is the trial's own rule (a full queue refuses, an inline design has no queue), so the queue itself is unbounded.
		this.queue = new BrokerQueue<Job>({ capacity: Infinity, policy: this.policy,
			ack: design.stage === 'receipt' && design.ack === 'commit' ? 'commit' : 'handoff',
			deliveries: design.stage === 'receipt' ? design.deliveries ?? 3 : 3 });
		if (design.stage !== 'audit')
			this.workers.add('workers', [this.queue], design.connectedWorkers ?? (design.stage === 'upload' ? design.workers : 2));
		if (design.stage === 'audit' && design.storage !== 'queue')
			this.log = new Log<Activity>(design.storage === 'short' ? 8 : 20);
	}

	get done() {
		return this.time >= this.end;
	}
	get end() { return this.redriveEnd ?? queueContracts[this.design.stage].end; }

	private affected(incident: NonNullable<WriteOrder['incident']>) {
		for (const job of this.jobs.values()) if (job.incident === incident) return job;
	}

	private get repairable() {
		if (!this.done || this.redriveEnd !== undefined) return;
		const job = this.affected('malformed');
		return job?.status === 'dead' ? job : undefined;
	}

	repairMalformed() {
		const job = this.repairable;
		if (!job) return false;
		this.redriveEnd = this.time + 2;
		job.status = 'waiting';
		job.eligible = this.time * 1000;
		this.queue.admit(job);
		this.engine.schedule((this.time + 1) * 1000, round);
		this.trace(job, 'Payload repaired and returned from dead-letter queue');
		return true;
	}

	get lease(): number | null {
		const design = this.design;
		if (design.stage === 'upload')
			return this.workers.slots.length * 5 + (design.mode === 'inline' ? 0 : design.capacity === 6 ? 2 : 5);
		if (design.stage === 'audit') return { queue: 4, short: 7, long: 10 }[design.storage];
		return null;
	}

	/** Plays the next second of the trial. */
	tick() {
		if (this.done) return;
		this.engine.advanceTo(this.engine.now + 1000);
	}
	/** The simulated ms the trial has played up to. */
	get reached() { return this.engine.now; }
	/** Plays every whole second that ends by `until` ms. */
	advanceTo(until: number) {
		while (!this.done && this.engine.now + 1000 <= until) this.tick();
	}

	/** Everything due at second `at`: attempts that end, retries that come due, arrivals, then free workers taking jobs. */
	private play(at: number) {
		this.started = true;
		this.time = at / 1000;
		if (this.time < this.end) this.engine.schedule(at + 1000, round);
		if (this.design.stage === 'audit') this.advanceAudit();
		else {
			this.finishAttempts(at);
			for (const job of this.jobs.values()) {
				if (job.status !== 'retry' || job.eligible > at) continue;
				job.status = 'waiting';
				this.trace(job, 'Ready for redelivery');
			}
			this.arrive();
			this.dispatch(at);
		}
	}
	/** The second just played closes: how long is the line, and how old is its oldest job. */
	private sample() {
		const { depth, oldest } = this.waiting();
		this.depthHistory.push(depth);
		this.ageHistory.push(oldest);
	}

	private trace(job: Job, text: string) {
		job.trace.push({ at: this.time, text });
	}

	private offer(kind: Kind, label: string, order?: number, incident?: WriteOrder['incident']) {
		const id = this.jobs.size + 1;
		const job: Job = {
			id, key: order ?? id, offeredAt: this.time, kind, label, order, incident, trace: [],
			status: 'waiting', state: 'waiting', attempts: 0, eligible: this.time * 1000, acceptedAt: null,
			completedAt: null, written: false, readMask: 0,
		};
		this.jobs.set(job.id, job);
		this.trace(job, 'Producer submitted');
		return job;
	}

	private accept(job: Job) {
		job.acceptedAt = this.time;
		this.trace(job, 'Producer received acknowledgement');
	}

	private enqueue(kind: Kind, label: string, order?: number, incident?: WriteOrder['incident']) {
		const job = this.offer(kind, label, order, incident);
		this.queue.admit(job);
		this.trace(job, 'Stored in work queue');
		this.accept(job);
	}

	get roles() {
		switch (this.design.stage) {
			case 'upload': return ['Creator'];
			case 'receipt': return ['Producer'];
			case 'order': return ['Shopper'];
			case 'priority': return ['Urgent pickup', 'Routine scanner'];
			case 'audit': return ['Activity producer'];
		}
	}
	testTraffic(role: string, count: 1 | 5) {
		const test = new QueueTrial(this.design, { role, count });
		while (!test.done) test.tick();
		return test.snapshot().jobs.map(job => job.label + ' · ' + queueJobStatus[job.status]);
	}
	private arrive() {
		const design = this.design;
		if (this.probe && this.time !== 0) return;
		if (design.stage === 'upload') {
			const volume = this.probe?.count ?? (design.profile === 'burst'
				? (this.time === 0 ? 8 : this.time <= 6 ? 1 : 0)
				: (this.time < 12 ? 3 : 0));
			if (!volume) return;
			const inline = design.mode === 'inline';
			const capacity = inline ? this.workers.slots.length : design.capacity;
			const busy = this.workers.slots.reduce((count, slot) => count + Number(slot.job !== undefined), 0);
			let open = capacity - busy - this.waiting().depth;
			for (let i = 0; i < volume; i++) {
				const job = this.offer('upload', 'Upload ' + (this.jobs.size + 1));
				if (open === 0) {
					job.status = 'rejected';
					this.trace(job, inline ? 'Rejected · every worker is busy' : 'Rejected · queue is full');
					continue;
				}
				open--;
				this.queue.admit(job);
				if (!inline) {
					this.trace(job, 'Stored in work queue');
					this.accept(job);
				}
			}
		} else if (design.stage === 'receipt' && this.time === 0) {
			for (const write of queueContracts.receipt.writes) {
				if (this.probe && this.jobs.size >= this.probe.count) break;
				this.enqueue('write', write.label, undefined, write.incident);
			}
		} else if (design.stage === 'order' && this.time === 0) {
			for (let order = 1; order <= (this.probe?.count ?? 3); order++) {
				this.enqueue('reserve', 'Reserve order ' + order, order);
				this.enqueue('ship', 'Ship order ' + order, order);
			}
		} else if (design.stage === 'priority') {
			if (this.probe) {
				const kind = this.probe.role === 'Urgent pickup' ? 'urgent' : 'routine';
				for (let i = 1; i <= this.probe.count; i++) this.enqueue(kind, this.probe.role + ' ' + i);
			} else if (this.time === 0) {
				for (let id = 1; id <= 8; id++) this.enqueue('routine', 'Routine scan ' + id);
			} else if (this.time <= 5) {
				this.enqueue('urgent', 'Urgent scan ' + (this.time * 2 - 1));
				this.enqueue('urgent', 'Urgent scan ' + this.time * 2);
			}
		}
	}

	private dispatch(at: number) {
		this.workers.dispatch(at, () => true, (job, slot) => {
			job.status = 'working';
			this.trace(job, 'Worker ' + (slot.index + 1) + ' started attempt ' + job.attempts);
			if (this.design.stage === 'receipt' && this.design.ack === 'handoff') {
				job.workerAcknowledgedAt = this.time;
				this.trace(job, 'Worker acknowledged at handoff');
			}
			return (job.kind === 'upload' ? 2 : job.kind === 'reserve' ? 3 : 1) * 1000;
		});
	}

	private finishAttempts(at: number) {
		this.workers.finish(at, (job, slot) => {
			if (this.design.stage === 'receipt') this.finishWrite(job, slot.started / 1000, this.design);
			else if (job.kind === 'ship' && job.order !== undefined && !this.reserved.has(job.order)) {
				this.queue.settle(job);
				job.status = 'invalid';
				this.trace(job, 'Destination rejected shipment · reservation is missing');
				this.trace(job, 'Worker acknowledged terminal failure');
			} else {
				if (job.kind === 'reserve' && job.order !== undefined) this.reserved.add(job.order);
				this.complete(job);
				if (this.design.stage === 'upload' && this.design.mode === 'inline') this.accept(job);
				else this.trace(job, 'Worker acknowledged completion');
			}
		});
	}

	private complete(job: Job) {
		// A job that was only read from a log or a shared queue never went through the work queue.
		if (job.state === 'working') this.queue.settle(job);
		job.status = 'complete';
		job.completedAt = this.time;
		this.trace(job, 'Work completed');
	}

	private finishWrite(job: Job, started: number, { ack, idempotent, deliveries = 3 }: Extract<QueueDesign, { stage: 'receipt' }>) {
		const retry = ack === 'commit';
		if (job.incident === 'malformed' && this.redriveEnd === undefined) {
			this.trace(job, 'Worker rejected malformed payload');
			this.retryWrite(job, deliveries, this.time + retryDelay);
			return;
		}
		if (job.incident === 'before-write' && job.attempts === 1) {
			this.trace(job, 'Worker failed before the write');
			this.retryWrite(job, deliveries, started + visibility);
			return;
		}
		if (job.written && idempotent) {
			this.suppressedWrites++;
			this.trace(job, 'Idempotency key suppressed a repeat write');
		} else {
			if (job.written) this.duplicateWrites++;
			this.trace(job, job.written ? 'Duplicate write committed' : 'Write committed');
			job.written = true;
		}
		if (job.incident === 'after-write' && job.attempts === 1) {
			this.trace(job, 'Worker failed after the write');
			if (retry) {
				this.trace(job, 'Worker acknowledgement lost after commit');
				this.retryWrite(job, deliveries, started + visibility);
				return;
			}
		}
		this.complete(job);
		if (retry) {
			job.workerAcknowledgedAt = this.time;
			this.trace(job, 'Worker acknowledged after commit');
		}
	}

	/** The attempt ended without a confirmation: the queue loses the job, sets it aside, or redelivers it at second `at`. */
	private retryWrite(job: Job, deliveries: number, at: number) {
		const outcome = this.queue.fail(job, at * 1000);
		if (outcome === 'lost') {
			job.status = 'lost';
			this.trace(job, 'Job lost · already acknowledged at handoff');
		} else if (outcome === 'dead') {
			job.status = 'dead';
			job.quarantinedAt = this.time;
			this.trace(job, 'Moved to dead-letter queue after ' + (deliveries === 3 ? 'three' : deliveries) + ' deliveries');
		} else {
			job.status = 'retry';
			this.trace(job, 'Retry scheduled for ' + at + ' s');
		}
	}

	private advanceAudit() {
		const now = this.time;
		this.log?.expire(now, event => {
			const job = this.jobs.get(event.id)!;
			job.status = 'expired';
			this.trace(job, 'Retention window ended');
		});
		if (this.probe ? now === 0 : now < 16) {
			for (let i = 0; i < (this.probe?.count ?? 2); i++) {
				const partition = i % 2;
				const job = this.offer('event', 'Activity event ' + (this.jobs.size + 1));
				if (this.log) {
					this.log.append({ id: job.id, user: partition, at: now }, partition);
					job.status = 'retained';
					this.trace(job, 'Appended to partition ' + (partition + 1));
				} else this.trace(job, 'Stored in shared queue');
				this.accept(job);
			}
		}
		if (this.log) {
			for (const group of readers) {
				if (group === 'analytics' && now < auditStart) continue;
				this.log.consume(group, 4, event => {
					this.readEvent(this.jobs.get(event.id)!, group);
					return true;
				});
			}
			return;
		}
		for (const job of this.jobs.values()) {
			if (job.status !== 'waiting') continue;
			this.readEvent(job, this.nextReader);
			if (now >= auditStart) this.nextReader = this.nextReader === 'history' ? 'analytics' : 'history';
		}
	}

	private readEvent(job: Job, group: Reader) {
		job.readMask |= group === 'history' ? 1 : 2;
		this.readerCounts[group]++;
		this.trace(job, readerNames[group] + ' received event');
		if (this.log) this.trace(job, readerNames[group] + ' committed its offset');
		else {
			this.complete(job);
			this.trace(job, 'Reader acknowledged and removed event');
		}
	}

	private waiting() {
		let depth = 0;
		let oldest = 0;
		const activeReaders = this.time < auditStart ? 1 : 3;
		for (const job of this.jobs.values()) {
			if (job.status !== 'waiting' && job.status !== 'retry' &&
				!(job.status === 'retained' && job.readMask !== activeReaders)) continue;
			depth++;
			oldest = Math.max(oldest, this.time - job.offeredAt);
		}
		return { depth, oldest };
	}

	snapshot() {
		const jobs = Array.from(this.jobs.values());
		const log = this.log?.snapshot();
		return {
			time: this.time, started: this.started, done: this.done, lease: this.lease,
			offered: jobs.length,
			accepted: jobs.filter(job => job.acceptedAt !== null).length,
			completed: jobs.filter(job => job.completedAt !== null).length,
			committed: jobs.filter(job => job.written).length,
			rejected: jobs.filter(job => job.status === 'rejected').length,
			deadLetters: jobs.filter(job => job.status === 'dead').length,
			repairableJobId: this.repairable?.id,
			...this.waiting(),
			depthHistory: this.depthHistory.slice(),
			ageHistory: this.ageHistory.slice(),
			peakDepth: Math.max(0, ...this.depthHistory),
			peakAge: Math.max(0, ...this.ageHistory),
			workers: this.workers.slots.map(slot => slot.job === undefined ? null : {
				jobId: slot.job.id, label: slot.job.label, due: slot.due / 1000, attempt: slot.job.attempts,
			}),
			jobs: jobs.map(({ id, label, status, trace, attempts, written, acceptedAt, completedAt, workerAcknowledgedAt }) =>
				({ id, label, status, attempts, written, acceptedAt, completedAt, workerAcknowledgedAt, trace: trace.slice() })),
			timelyReceipts: jobs.filter(job => job.acceptedAt !== null && job.acceptedAt - job.offeredAt <= 1).length,
			retained: log?.retained,
			partitions: log?.partitions,
			readers: this.design.stage === 'audit' ? readers.map((group, index) => ({
				name: readerNames[group],
				active: group === 'history' || this.time >= auditStart,
				total: this.readerCounts[group],
				offsets: log?.groups[index].offsets,
				lag: log?.groups[index].lag,
				expired: log?.groups[index].skipped,
			})) : [],
		};
	}

	visuals(): readonly RunVisual[] {
		const snap = this.snapshot();
		const waiting = snap.jobs.filter(job => job.status === 'waiting' || job.status === 'retry');
		const belt: RunVisual = { label: this.design.stage === 'upload' ? 'Upload queue' : 'Retry queue',
			tiles: waiting.slice(0, 6).map(job => '#' + job.id),
			detail: snap.depth + ' waiting · ' + snap.rejected + ' rejected', status: snap.rejected ? 'missed' : snap.depth ? 'waiting' : undefined };
		if (this.design.stage === 'upload') {
			const upload = snap.jobs[2];
			return [belt, { label: 'Creators',
				detail: snap.timelyReceipts + '/' + snap.offered + ' receipts within 1 s · ' + snap.completed + '/' + snap.offered + ' uploads complete',
				transfers: snap.accepted,
				status: this.done && snap.completed === snap.offered && snap.timelyReceipts === snap.offered ? 'good' : snap.rejected ? 'missed' : 'waiting' },
				{ label: 'Upload 3', detail: upload ? queueJobStatus[upload.status] + ' · ' +
					(upload.acceptedAt === null ? 'Receipt pending' : 'Receipt at ' + upload.acceptedAt + ' s') +
					(upload.completedAt === null ? '' : ' · Ready at ' + upload.completedAt + ' s') : 'Awaiting submission',
					status: upload?.status === 'rejected' ? 'missed' : upload?.status === 'complete' ? 'good' : 'waiting' }];
		}
		if (this.design.stage !== 'receipt') return [];
		const replay = this.affected('after-write');
		const label = replay?.label ?? queueContracts.receipt.writes.find(w => w.incident === 'after-write')?.label ?? 'Write';
		return [belt, { label, detail: replay ? queueJobStatus[replay.status] + ' · delivery ' + replay.attempts +
			(replay.written ? ' · committed' : '') +
			(replay.workerAcknowledgedAt === undefined ? ' · worker acknowledgement pending' : ' · acknowledged at ' + replay.workerAcknowledgedAt + ' s') +
			(this.duplicateWrites ? ' · duplicate write applied' : this.suppressedWrites ? ' · repeat suppressed' : '') : 'Awaiting first delivery',
			status: this.duplicateWrites ? 'missed' : replay?.status === 'complete' ? 'good' : 'waiting' },
			{ label: 'Dead-letter tray', detail: snap.deadLetters + ' quarantined' + (this.redriveEnd === undefined ? '' :
				this.affected('malformed')?.completedAt === null ? ' · repaired job back in the work queue' : ' · repaired write committed'),
				tiles: snap.jobs.filter(job => job.status === 'dead').map(job => '#' + job.id) }];
	}

	result(): { card: Scorecard; observation: string; outcomes?: Record<string, number> } {
		const design = this.design;
		const jobs = Array.from(this.jobs.values());
		const end = queueContracts[design.stage].end;
		const snap = this.snapshot();
		const card: Scorecard = {
			scenario: 'queues',
			stage: queueScoreStage(design),
			workload: queueContracts[design.stage].name + (design.stage === 'upload'
				? (design.profile === 'burst' ? ' · Short burst' : ' · Sustained traffic') : '') + ' · ' + end + ' s',
			design: describeQueueDesign(design),
			rows: [
				{ id: 'depth', label: 'Peak waiting depth', value: snap.peakDepth },
				{ id: 'age', label: 'Peak oldest waiting age', value: snap.peakAge, unit: 's' },
				...(snap.lease === null ? [] : [{ id: 'lease', label: 'Lease', value: snap.lease, unit: '$/hr' }]),
			],
		};
		if (design.stage === 'upload') {
			const acknowledged = snap.timelyReceipts;
			card.passed = acknowledged === jobs.length && snap.completed === jobs.length;
			card.summary = { goals: [
				goalReading('ack', 'Acknowledged within 1 s', acknowledged, jobs.length, 'count'),
				goalReading('done', 'Completed by 16 s', snap.completed, jobs.length, 'count'),
			] };
			card.rows = [
				countMetric('ack', 'Acknowledged within 1 s', acknowledged, jobs.length),
				countMetric('done', 'Completed by 16 s', snap.completed, jobs.length),
				{ id: 'rejected', label: 'Rejected at admission', value: snap.rejected },
				...timingMetrics(jobs.flatMap(job => job.completedAt === null ? [] : [job.completedAt - job.offeredAt]), 'Completion time', 's'),
				...card.rows,
			];
			return { card, outcomes: { 'Receipts within 1 s': acknowledged, 'Uploads offered': snap.offered,
				'Accepted without timely receipt': snap.offered - snap.rejected - acknowledged,
				'Admitted uploads unfinished': snap.offered - snap.rejected - snap.completed,
				...(snap.completed ? { 'Completion time p95 (s)': Number(card.rows.find(row => row.id === 'Completion time-p95')?.value) } : {}) }, observation: acknowledged + ' uploads got a receipt within 1 s. ' +
				snap.completed + ' finished by 16 s, and ' + snap.rejected + ' were refused at admission.' };
		}
		if (design.stage === 'receipt') {
			const lost = jobs.filter(job => job.status === 'lost').length;
			const retries = jobs.reduce((sum, job) => sum + Math.max(0, job.attempts - 1), 0);
			const malformed = this.affected('malformed');
			const required = queueContracts.receipt.writes.filter(w => w.incident !== 'malformed').length;
			const valid = jobs.filter(job => job.incident !== 'malformed');
			const distinct = valid.filter(job => job.written).length;
			const quarantinedMalformed = malformed?.quarantinedAt !== undefined;
			const validLost = valid.filter(job => job.status === 'lost').length;
			const validQuarantined = valid.filter(job => job.status === 'dead').length;
			const acknowledged = valid.filter(job => job.workerAcknowledgedAt !== undefined && job.workerAcknowledgedAt <= end).length;
			const settled = valid.filter(job => job.completedAt !== null && job.completedAt <= end &&
				job.workerAcknowledgedAt !== undefined && job.workerAcknowledgedAt <= end).length;
			card.passed = settled === required && this.duplicateWrites === 0 && quarantinedMalformed;
			card.summary = { goals: [
				goalReading('settled', 'Settled valid jobs by 12 s', settled, required, 'count'),
				goalReading('duplicate', 'Duplicate writes', this.duplicateWrites, 0, 'count', true),
				goalReading('quarantine', 'Malformed job quarantined', Number(quarantinedMalformed), 1, 'count'),
			] };
			card.rows = [
				countMetric('writes', 'Distinct valid writes committed', distinct, required),
				countMetric('worker-ack', 'Valid jobs acknowledged by workers', acknowledged, required),
				countMetric('settled', 'Valid jobs committed and acknowledged by 12 s', settled, required),
				{ id: 'duplicate', label: 'Duplicate writes', value: this.duplicateWrites },
				{ id: 'suppressed', label: 'Repeats suppressed by idempotency', value: this.suppressedWrites },
				{ id: 'retries', label: 'Redeliveries', value: retries },
				{ id: 'lost', label: 'Jobs lost after handoff', value: lost },
				{ id: 'valid-lost', label: 'Valid jobs lost after handoff', value: validLost },
				{ id: 'valid-dlq', label: 'Valid jobs quarantined', value: validQuarantined },
				{ id: 'dlq', label: 'Dead-lettered jobs', value: snap.deadLetters },
				{ id: 'quarantine-time', label: 'Malformed job quarantine (s)', value: malformed?.quarantinedAt ?? null },
				...(this.redriveEnd === undefined ? [] : [{ id: 'redriven', label: 'Repaired write committed (s)', value: malformed?.completedAt ?? null }]),
				...card.rows,
			];
			const quarantined = validQuarantined + Number(quarantinedMalformed);
			return { card, outcomes: { 'Valid jobs committed and acknowledged by 12 s': settled,
				'Distinct valid writes committed': distinct, 'Valid jobs acknowledged by workers': acknowledged,
				'Malformed job quarantined': Number(quarantinedMalformed),
				'Malformed job deliveries': (malformed?.attempts ?? 0) - Number(!!malformed?.written) }, observation: distinct + ' of the original six valid writes committed, and ' +
				acknowledged + ' valid jobs received worker acknowledgements. The destination applied ' +
				this.duplicateWrites + ' duplicate writes, and the broker quarantined ' + quarantined + (quarantined === 1 ? ' job.' : ' jobs.') +
				(this.redriveEnd !== undefined && malformed?.written ? ' The repaired job committed after redrive.' : '') };
		}
		if (design.stage === 'order') {
			const onTime = jobs.filter(job => job.kind === 'ship' && job.completedAt !== null && job.completedAt <= shippingDeadline).length;
			const invalid = jobs.filter(job => job.status === 'invalid').length;
			card.passed = onTime === 3 && invalid === 0;
			card.summary = { goals: [
				goalReading('shipped', 'Correct shipments by 8 s', onTime, 3, 'count'),
				goalReading('invalid', 'Shipments before reservation', invalid, 0, 'count', true),
			] };
			card.rows = [
				countMetric('shipped', 'Correct shipments by 8 s', onTime, 3),
				{ id: 'invalid', label: 'Shipments attempted before reservation', value: invalid },
				...card.rows,
			];
			return { card, outcomes: {'Correct shipments by 8 s': onTime}, observation: onTime + ' orders shipped correctly by 8 s. ' +
				invalid + ' shipment attempts reached the destination before their reservation.' };
		}
		if (design.stage === 'priority') {
			const onTime = (kind: Kind, limit: number) => jobs.filter(job => job.kind === kind &&
				job.completedAt !== null && job.completedAt - job.offeredAt <= limit).length;
			const urgent = onTime('urgent', 2);
			const routine = onTime('routine', 6);
			card.passed = urgent >= 7 && routine >= 5;
			card.summary = { goals: [
				goalReading('urgent', 'Urgent scans within 2 s', urgent, 7, 'count', false, 10),
				goalReading('routine', 'Routine scans within 6 s', routine, 5, 'count', false, 8),
			] };
			card.rows = [
				countMetric('urgent', 'Urgent scans within 2 s', urgent, 10),
				countMetric('routine', 'Routine scans within 6 s', routine, 8),
				...card.rows,
			];
			return { card, outcomes: {'Urgent scans within 2 s': urgent, 'Routine scans within 6 s': routine},
				observation: urgent + ' urgent scans and ' + routine + ' routine scans met their deadlines with the same two workers.' };
		}
		const { history, analytics } = this.readerCounts;
		const expired = snap.readers[1].expired;
		card.passed = history === 32 && analytics === 32;
		card.summary = { goals: [
			goalReading('live', 'Events in live view', history, 32, 'count'),
			goalReading('audit', 'Events in audit view', analytics, 32, 'count'),
		] };
		card.rows = [
			countMetric('live', 'Events in live view', history, 32),
			countMetric('audit', 'Events in audit view', analytics, 32),
			{ id: 'expired', label: 'Expired before audit could read', value: expired ?? null },
			...card.rows,
		];
		return { card, observation: 'The live view received ' + history + ' events and the audit view received ' + analytics +
			' events.' + (expired ? ' The audit missed ' + expired + ' expired offsets.' : '') };
	}
}
