import { wired } from './fitting';
import { uploadService, type UploadFile } from '../../game/upload-service';
import { messageHopMs } from '../../game/traffic';
import type { Machine } from '../../factory/topology';
import { bench, fit, type Goal, type LineCard, type StationPlan, type Tape, type Upload } from './line-core';

const intake = {
	id: 'upload-intake',
	pads: bench(
		['client', 'Artists'],
		['app', 'Node.js'],
		['queue', 'RabbitMQ'],
		['worker', 'Celery'],
		['store', 'PostgreSQL'],
	),
	sockets: [
		fit(
			1,
			'ticket',
			'Issue ID',
			'The first check follows the reply. Can the client already see its job?',
			['First byte', 'early'],
			['Enqueued', 'queued'],
			['Finished', 'done'],
		),
		wired(
			4,
			fit(
				3,
				'update',
				'Report to SQL',
				'Celery can write Running and Done to the same row that Node.js reads.',
				['Off', false],
				['On', true],
			),
		),
		fit(
			0,
			'poll',
			'Poll interval',
			'Judges keep checking until completion. Status checks and new uploads share Node.js.',
			['100 ms', 100],
			['250 ms', 250],
			['500 ms', 500],
			['1 s', 1000],
		),
		fit(
			0,
			'backoff',
			'When queued',
			'After a Queued answer, optionally wait 1.5 s before checking again.',
			['Steady', false],
			['Back off', true],
		),
		fit(
			1,
			'stream',
			'Write bytes',
			'Release RAM after each 2 MiB part or hold the whole upload until its last byte.',
			['Whole', false],
			['Chunks', true],
		),
		fit(
			4,
			'discard',
			'Partial data',
			'Keep or delete staged pieces after a disconnect. Here a retry starts at byte zero.',
			['Keep', false],
			['Delete', true],
		),
	],
};
const file = (name: string, size: number, start: number, work: number, cancelAt?: number): UploadFile => ({
	name,
	size,
	start,
	work,
	cancelAt,
});
const ids = (n: number, due: number): Goal[] => [
	['ids', 'Valid IDs in 500 ms', n],
	['ready', 'Ready by ' + due + ' s', n],
];
const seen = (n: number): Goal => ['seen', 'Seen in 600 ms', n];
export const uploads: LineCard[] = [
	{
		...intake,
		goal: 1,
		title: 'Did my entry arrive?',
		start: [2, 1, 0, 0, 0, 0],
		brief:
			'Four artists each check their ID once. Return a working ID within 500 ms of the last byte. Finish all previews by 4.5 s.',
		lesson: 'The first check needs a durable record to find. An accepted job can still be waiting for a worker.',
		load: {
			mode: 'ingest',
			duration: 7000,
			due: 4500,
			clients: 0,
			files: ['Ada', 'Bo', 'Inez', 'Luna'].map((name, i) => file(name, 4, i * 250, 1000)),
		},
		goals: ids(4, 4.5),
	},
	{
		...intake,
		goal: 2,
		title: 'Four judges',
		start: [1, 0, 0, 0, 0, 0],
		brief:
			'Four judges track each preview. Two late files compete with status checks. Return 8 valid IDs in 500 ms, finish by 8 s and show Done within 600 ms.',
		lesson:
			'Writing progress makes it visible. Checking too often can starve the uploads. Checking too slowly hides a completed preview.',
		load: {
			mode: 'ingest',
			duration: 10000,
			due: 8000,
			clients: 4,
			files: [1250, 1750, 1250, 1500, 1250, 1750, 1250, 1250].map((work, i) =>
				file(
					['Ada', 'Bo', 'Inez', 'Luna', 'Kai', 'Zoe', 'Mika', 'Sol'][i],
					4,
					i < 6 ? i * 35 : 950 + (i - 6) * 60,
					work,
				),
			),
		},
		goals: [...ids(8, 8), seen(8)],
	},
	{
		...intake,
		goal: 3,
		title: 'An interrupted video',
		start: [1, 1, 2, 0, 0, 0],
		brief:
			'One of four uploads drops after 6 MiB. Keep 3 working IDs in 500 ms, previews by 6 s, Done within 600 ms, RAM ≤8 MiB and no partial data or job.',
		lesson:
			'Streaming releases memory earlier but writes pieces before the upload is complete. Remove orphaned pieces when clients always restart.',
		load: {
			mode: 'ingest',
			duration: 7000,
			due: 6000,
			clients: 1,
			files: [
				file('Keynote', 16, 0, 1250),
				file('Opening', 12, 0, 1250),
				file('Trailer', 16, 250, 1250),
				file('Retake', 16, 250, 1250, 6),
			],
		},
		goals: [
			...ids(3, 6),
			seen(3),
			['memory', 'Peak RAM', 8, true, 'MiB'],
			['orphan', 'Orphans', 0, true, 'MiB'],
			['partial', 'Partial jobs', 0, true],
		],
	},
];

const machine = (id: string, kind: Machine['kind']): Machine => ({ id, label: id, kind, level: 1, x: 0, y: 0 });
export function runUpload(batch: Upload, plan: StationPlan, seed: number, tape: Tape) {
	const api = machine('api', 'app'),
		db = machine('db', 'primary');
	const chunk = 2,
		tick = 250;
	const service = uploadService({
		files: batch.files,
		clients: batch.clients,
		duration: batch.duration,
		deadline: batch.due,
		seed,
		hopMs: messageHopMs,
		ackMs: 500,
		delayMs: 600,
		queryWork: 0.15,
		maxWait: 100,
		chunk,
		tick,
		stagger: 9,
		interval: plan.poll,
		backoff: plan.backoff,
		stream: plan.stream,
		discard: plan.discard,
		early: plan.ticket === 'early',
		inline: plan.ticket === 'done',
		api,
		db,
		fiber: 'client',
		broker: 'queue',
		workers: [{ id: 'worker', slots: plan.slots, writes: plan.update }],
		board: { nodes: [api, db], links: [], authorPrimary: false, replicaShare: 0 },
	});
	// Inspect the real service just after incoming chunks. Don't synthesize a write for a cancelled part.
	const rounds = new Set<number>();
	for (const f of batch.files)
		for (let i = 0; i < (f.cancelAt ?? f.size) / chunk; i++) rounds.add(f.start + i * tick);
	const received = new Map<number, number>();
	for (const at of [...rounds].sort((a, b) => a - b)) {
		service.advanceTo(at + 1);
		for (const job of service.jobs) {
			const before = received.get(job.id) ?? 0;
			if (job.bytes === before) continue;
			received.set(job.id, job.bytes);
			tape.record(at, 1, 'write', job.id, job.name + ' · ' + job.bytes + '/' + job.size + ' MiB', 0);
			if (job.aborted) {
				tape.record(at, 4, 'drop', job.id, job.name + ' disconnected · ' + job.staged + ' MiB left on disk', 1);
			} else if (job.staged) tape.record(at, 4, 'write', job.id, job.name + ' · ' + job.staged + ' MiB staged', 1);
		}
	}
	service.advanceTo(batch.duration);
	for (const j of service.jobs) {
		const mark = (
			at: number | undefined,
			pad: number,
			op: Parameters<Tape['record']>[2],
			text: string,
			from?: number,
			until?: number,
		) => {
			if (at !== undefined) tape.record(at, pad, op, j.id, j.name + ' · ' + text, from, until);
		};
		if (j.rejected) mark(j.final, 1, 'drop', 'Upload refused behind status checks', 0);
		mark(j.queued, 4, 'write', 'Queued', 1);
		mark(j.enqueued, 2, 'wait', 'Waiting for Celery', 1, j.startWork);
		mark(j.ack, 0, 'reply', 'ID ' + j.id + ' issued', 1);
		mark(j.startWork, 3, 'work', 'Making preview', 2, j.ready);
		mark(j.running, 4, 'write', 'Running', 3);
		mark(j.ready, 3, 'reply', j.done === undefined ? 'Preview ready locally' : 'Preview ready');
		mark(j.done, 4, 'write', 'Completed', 3);
		let previous = '';
		for (const poll of j.pollLog) {
			if (poll.state === previous) continue;
			previous = poll.state;
			mark(poll.at, 1, 'read', 'Check ID ' + j.id, 0);
			mark(poll.reply, 0, poll.state === '404' || poll.state === '503' ? 'drop' : 'reply', poll.state, 1);
		}
		if (j.seen === batch.clients && batch.clients && j.ready !== undefined && j.observed !== undefined)
			mark(j.observed, 0, 'reply', 'Last judge saw Done after ' + Math.ceil(j.observed - j.ready) + ' ms', 1);
	}
	const metrics = service.metrics();
	tape.count('ids', metrics['Valid acks within 500 ms']);
	tape.count('ready', metrics['Jobs completed by deadline']);
	tape.count('seen', metrics['All dashboards updated within 600 ms (jobs)']);
	tape.count('memory', metrics['Peak API body memory (MiB)']);
	tape.count('orphan', metrics['Orphaned upload data (MiB)']);
	tape.count('partial', metrics['Incomplete uploads accepted']);
}
