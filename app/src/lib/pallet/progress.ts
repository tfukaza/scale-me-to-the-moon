import { uploadService, type Job, type UploadFile } from '../game/upload-service';
import type { Machine } from '../factory/topology';
import { messageHopMs, type TrafficStay } from '../game/traffic';
export type { Poll } from '../game/upload-service';

export interface ProgressPlan {
	files: readonly [UploadFile, UploadFile];
	duration: number;
	deadline: number;
	ackMs: number;
	delayMs: number;
	maxGapMs?: number;
	maxReplyMs?: number;
	seed: number;
	pollBudget?: number;
	keepHistory?: boolean;
}
export const apiWaitLimit = 24;
export const pollIntervals = [10, 250, 1200] as const;
export interface ProgressDesign {
	ticket: 'early' | 'queued' | 'done';
	linked: boolean;
	interval: number;
	ledger?: boolean;
}
export const progressPlan: ProgressPlan = {
	files: [
		{ name: '◆', size: 4, start: 0, work: 1350 },
		{ name: '●', size: 4, start: 550, work: 1250 },
	],
	duration: 4500,
	deadline: 3500,
	ackMs: 500,
	delayMs: 600,
	seed: 7143,
};
export const reportPlan: ProgressPlan = {
	...progressPlan,
	files: [
		{ name: 'Daily balances', start: 30, size: 4, work: 1080 },
		{ name: 'Monthly tax report', start: 580, size: 4, work: 1550 },
	],
	pollBudget: 5,
	keepHistory: true,
};
export const progressStarter: ProgressDesign = {
	ticket: 'early',
	linked: false,
	interval: 1200,
};

function machine(id: string, kind: Machine['kind']): Machine {
	return { id, label: id, kind, level: 1, x: 0, y: 0 };
}

export type ProgressJob = Readonly<Job>;

// A short view of the real admissions. The same message can never be in both
// the waiting rack and the spindle. Keep simultaneous refusals separately.
export const spillDuration = 32;
export interface IntakeStay extends TrafficStay {
	/** A full intake rejects the arriving load. A later fault returns a report. */
	readonly refusedAtIntake?: boolean;
	readonly version?: number;
}
export class Intake {
	serving?: IntakeStay;
	readonly waiting: IntakeStay[] = [];
	readonly refused: IntakeStay[] = [];
	read(stays: readonly IntakeStay[], now: number) {
		this.serving = undefined;
		this.waiting.length = this.refused.length = 0;
		for (const stay of stays) {
			if (stay.node !== 'api' || stay.arrive > now) continue;
			if (stay.rejected) {
				if (now - stay.arrive < spillDuration) this.refused.push(stay);
			} else if (stay.start > now) this.waiting.push(stay);
			else if (stay.end > now) this.serving = stay;
		}
	}
}
export class ProgressRun {
	readonly intake = new Intake();
	private readonly service;
	readonly jobs: readonly [ProgressJob, ProgressJob];
	constructor(
		readonly plan: ProgressPlan,
		readonly design: ProgressDesign,
	) {
		if (!Number.isFinite(design.interval) || design.interval <= 0)
			throw new RangeError('Invalid polling interval');
		const api = machine('api', 'app'),
			db = machine('db', 'primary');
		this.service = uploadService({
			...plan,
			files: [...plan.files],
			hopMs: messageHopMs,
			statusStorage: design.ledger ? 'append' : 'replace',
			board: {
				nodes: [api, db],
				links: [],
				authorPrimary: false,
				replicaShare: 0,
			},
			api,
			db,
			fiber: 'client',
			broker: 'queue',
			workers: [{ id: 'worker', slots: 1, writes: design.linked }],
			queryWork: 0.15,
			maxWait: apiWaitLimit,
			chunk: 2,
			tick: 250,
			clients: 1,
			stagger: 0,
			backoff: false,
			stream: true,
			discard: true,
			early: design.ticket === 'early',
			inline: design.ticket === 'done',
			interval: design.interval,
		});
		this.jobs = [this.service.jobs[0], this.service.jobs[1]];
	}
	get now() {
		return this.service.now;
	}
	get duration() {
		return this.plan.duration;
	}
	get traffic() {
		return this.service.traffic;
	}
	get queue() {
		return this.service.line;
	}
	depth() {
		return this.service.depth();
	}
	get active() {
		for (let i = 0; i < this.jobs.length; i++) {
			const j = this.jobs[i];
			if (j.startWork !== undefined && j.ready === undefined) return i;
		}
		return -1;
	}
	advanceTo(ms: number) {
		this.service.advanceTo(ms);
		this.intake.read(this.traffic.stays, this.now);
	}
	records(i: number) {
		return this.jobs[i].records;
	}
	private completeHistory(j: ProgressJob) {
		const rows = j.records;
		return (
			rows.length === 3 &&
			rows[0].id === j.id &&
			rows[0].state === 'Queued' &&
			rows[0].at === j.queued &&
			rows[1].id === j.id &&
			rows[1].state === 'Running' &&
			rows[1].at === j.running &&
			rows[2].id === j.id &&
			rows[2].state === 'Completed' &&
			rows[2].at === j.done
		);
	}
	private valid(j: ProgressJob) {
		return (
			j.ack !== undefined &&
			j.final !== undefined &&
			j.enqueued !== undefined &&
			j.ack >= j.enqueued &&
			j.ack - j.final <= this.plan.ackMs &&
			!j.unknown
		);
	}
	private seen(j: ProgressJob) {
		return j.ready !== undefined && j.observed !== undefined && j.observed - j.ready <= this.plan.delayMs;
	}
	issue(j: ProgressJob): string {
		if (j.unknown) return '404 · The first check found no saved job.';
		if (j.rejected) return '503 · The upload timed out behind status checks.';
		if (j.error && j.ready !== undefined && j.status === 'Queued')
			return j.ack === undefined
				? 'The worker finished. Node.js is still waiting for a saved completion before releasing the ticket.'
				: 'The worker finished, but the customer keeps receiving the queued record.';
		if (j.error) return j.error;
		if (j.failures) return '503 · A status check exceeded the API wait limit.';
		if (j.final !== undefined && (j.ack ?? this.now) - j.final > this.plan.ackMs)
			return 'The customer waited too long for a ticket.';
		if ((j.ready ?? this.now) > this.plan.deadline) return 'The worker missed the deadline.';
		if (j.ready !== undefined && (j.observed ?? this.now) - j.ready > this.plan.delayMs)
			return 'The customer learned about completion too late.';
		if (this.plan.keepHistory && j.done !== undefined && !this.completeHistory(j))
			return (
				'PostgreSQL kept ' + j.records.length + ' of 3 receipts. The office needs Queued, Running and Done.'
			);
		if (this.now >= this.duration && (!this.valid(j) || !this.seen(j)))
			return 'The customer never confirmed completion with a valid ticket.';
		return '';
	}
	private get polls() {
		return this.jobs[0].polls + this.jobs[1].polls;
	}
	private get overBudget() {
		return this.plan.pollBudget !== undefined && this.polls > this.plan.pollBudget;
	}
	get passed() {
		return (
			!this.overBudget &&
			this.service.refused === 0 &&
			this.jobs.every((j) => this.valid(j) && this.seen(j) && !this.issue(j))
		);
	}
	snapshot() {
		let retained = 0,
			histories = 0,
			acks = 0,
			completed = 0,
			seen = 0,
			why = '';
		for (const j of this.jobs) {
			retained += j.records.length;
			if (this.completeHistory(j)) histories++;
			if (this.valid(j)) acks++;
			if (j.ready !== undefined && j.ready <= this.plan.deadline) completed++;
			if (this.seen(j)) seen++;
			if (!why) why = this.issue(j);
		}
		if (!why && this.overBudget)
			why =
				this.polls + ' status checks used. The two customers share a limit of ' + this.plan.pollBudget + '.';
		if (!why && this.service.refused) why = '503 · The API queue exceeded its wait limit.';
		return {
			now: this.now,
			jobs: this.jobs,
			waiting: this.service.waiting,
			busy: Number(this.active >= 0),
			depth: this.depth(),
			rejected: this.service.refused,
			polls: this.polls,
			retained,
			histories,
			acks,
			completed,
			seen,
			passed: this.passed,
			why,
		};
	}
}

// Compute only while inspecting the drawer. A status read in flight hasn't reached the client.
export function receipts(job: ProgressJob) {
	return job.records.map((r) => ({
		...r,
		seen: job.pollLog.some((reply) => reply.recordedAt === r.at && reply.state === r.state),
	}));
}
