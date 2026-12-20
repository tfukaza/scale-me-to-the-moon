import { wired } from './fitting';
import { uploadClientReadings } from '../../game/upload-readings';
import { uploadService, type Job, type Poll, type PollVisit, type UploadFile } from '../../game/upload-service';
import { jobStamp, type JobState } from './job-stamp';
import { inspectOrder, requestSlip } from '../../game/resources/order';
import type { Mark } from './types';
import { messageHopMs } from '../../game/traffic';
import type { Machine } from '../../factory/topology';
import { bench, fit, Tape, type Goal, type LineCard, type StationPlan, type Upload } from './line-core';

const apiLimit = 8;
const intake = {
	id: 'upload-intake',
	pads: bench(
		['client', 'Artists'],
		['app', 'Server platform', 'nodejs'],
		['queue', 'RabbitMQ', 'rabbitmq'],
		['worker', 'Server platform worker', 'nodejs'],
		['store', 'PostgreSQL', 'postgresql'],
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
				'The worker can write Running and Done to the same row that the API reads.',
				['Off', false],
				['On', true],
			),
		),
		fit(
			0,
			'poll',
			'Poll interval',
			'Uploads and status checks share ' + apiLimit + ' places on the server platform, including the one running.',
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
			'Flush each 2 MiB part or the whole upload. Each flush uses PostgreSQL and holds RAM until it returns.',
			['Whole', false],
			['Chunks', true],
		),
		fit(
			4,
			'discard',
			'Partial data',
			'Delete uses one PostgreSQL operation after the final flush. A retry starts at byte zero.',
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
			files: [1250, 1750, 1250, 1500, 1250, 1750, 1250, 1250].map((work, i) => ({
				clientId: 'panel', clientName: 'Judge',
				...file(
					['Ada', 'Bo', 'Inez', 'Luna', 'Kai', 'Zoe', 'Mika', 'Sol'][i],
					4,
					i < 6 ? i * 35 : 950 + (i - 6) * 60,
					work,
				),
			})),
		},
		goals: [...ids(8, 8), seen(8)],
	},
	{
		...intake,
		goal: 3,
		title: 'An interrupted video',
		promise: '3 previews · 8 MiB RAM · No leftovers',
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
			].map((file, i) => ({ ...file, clientName: 'Editor ' + (i + 1) })),
		},
		goals: [
			...ids(3, 6),
			seen(3),
			['memory', 'Peak RAM', 8, true, 'MiB'],
			['orphan', 'Orphans', 0, true, 'MiB'],
			['partial', 'Incomplete uploads accepted', 0, true],
		],
	},
];

function visit(tape: Tape, job: Job, pad: number, from: number, depart: number, slot: PollVisit) {
	const label = job.name + ' · Check ID ' + job.id;
	const waiting = slot.start > slot.arrive;
	if (waiting) {
		const wait = tape.record(slot.arrive, pad, 'wait', job.id, label, from, slot.start);
		if (wait) {
			wait.waitingFor = 'read';
			wait.departed = depart;
		}
	}
	const refused = slot.start === slot.end;
	const reason = slot.apiFull !== undefined ? ' · Server platform full (' + slot.apiFull + ')' : ' · refused';
	const read = tape.record(
		slot.start, pad, refused ? 'drop' : 'read', job.id, refused ? label + reason : label,
		waiting ? undefined : from, slot.end,
	);
	if (read && !waiting) read.departed = depart;
	if (read && slot.apiFull !== undefined) {
		read.bufferFull = 'intake';
		read.waitingFor = 'read';
	}
}

function statusReply(mark: Mark, job: Job, poll: Poll, last: boolean) {
	// Each copy comes from the value captured by that particular lookup.
	const { state, recordedAt } = poll;
	mark.departed = poll.responded;
	const items = state === '404' || state === '503' ? [] : [jobStamp(job.id, state)];
	const expected = last ? [jobStamp(job.id, 'Completed')] : items.length ? items : [jobStamp(job.id, 'Queued')];
	Object.assign(
		mark,
		inspectOrder(expected, items, last && job.ready !== undefined ? mark.at - job.ready : 0, 600),
	);
	mark.request = requestSlip(poll.at, 'Read', 'Receipt', 'Job ' + job.id, [jobStamp(job.id)]);
	mark.contents = 'receipts';
	if (state === '503' && (poll.refusedBy === 'api' || poll.refusedBy === 'db')) {
		const api = poll.refusedBy === 'api';
		const check = poll === job.firstPoll ? 'first poll' : 'poll';
		const full = api && poll.api.apiFull !== undefined;
		mark.diagnosis = {
			pad: api ? 1 : 4,
			summary: job.name + ' · ' + (api ? 'Server platform' : 'PostgreSQL') +
				(full ? ' full (' + poll.api.apiFull + ') · ' : ' refused ') + check + ' · 503',
		};
	}
	if (recordedAt !== undefined)
		mark.input = {
			label: 'SQL at lookup',
			text: 'Job ' + job.id + ' · ' + state + ' saved at ' + Math.round(recordedAt) + ' ms',
			order: inspectOrder(items, items).order,
		};
	mark.stage = last ? 'Result' : 'Ledger';
}

const machine = (id: string, kind: Machine['kind']): Machine => ({
	id,
	label: id,
	kind,
	level: 1,
	x: 0,
	y: 0,
});

function showPeak(
	tape: Tape,
	batch: Upload,
	peak: ReturnType<typeof uploadService>['bodyPeak'],
	chunk: number,
) {
	const boxes = batch.boxes;
	if (!boxes || !peak.size) return;
	// Annotate a real intake event. The buffer observation is neither a new upload nor a delivery.
	const mark = tape.marks.findLast((m) => m.at === peak.at && m.pad === 1 && m.op === 'write');
	if (!mark) return;
	const held = peak.buffers.filter((b) => b.size);
	const parts = held.flatMap(({ id, offset, size }) =>
		boxes[id - 1].payload.slice(offset / chunk, (offset + size) / chunk),
	);
	const sizes = held.map((b) => b.size).join(' + ');
	const files = held.map((b) => batch.files[b.id - 1].name + ' ' + b.size).join(' + ');
	mark.stage = 'Held';
	mark.order = inspectOrder(parts, parts).order;
	mark.text = 'Server platform RAM · ' + files + ' = ' + peak.size + ' MiB';
	mark.diagnosis = { pad: mark.pad, summary: 'Server platform RAM · ' + sizes + ' = ' + peak.size + ' MiB' };
	tape.sample('memory', mark);
}

/** The incoming byte and the durable write are different events. Trace
 * the store's actual queue and reply, then inspect only committed bytes. */
function stagingPath(tape: Tape, batch: Upload, job: Job, chunk: number) {
	for (const visit of job.staging) {
		const { sent, arrive, start, end, size, stored, refused, operation } = visit;
		const label = job.name + ' · ' + (operation === 'delete' ? 'Delete ' : 'Stage ') + size + ' MiB';
		const waiting = arrive < start;
		if (waiting) {
			const wait = tape.record(arrive, 4, 'wait', job.id, label + ' · waiting', 1, start);
			if (wait) {
				wait.departed = sent;
				wait.stockKey = job.id;
				wait.waitingFor = operation === 'delete' ? 'read' : 'write';
			}
		}
		const mark = tape.record(
			start, 4, refused ? 'drop' : 'write', job.id, label + (refused ? ' refused' : ''),
			waiting ? undefined : 1, end,
		);
		if (mark) {
			mark.stockKey = job.id;
			if (!waiting) mark.departed = sent;
			if (!refused && operation === 'delete') mark.withdrawal = true;
		}
		if (refused) {
			if (mark) tape.sample(operation === 'delete' ? 'orphan' : 'ids', mark);
			continue;
		}
		const reply = tape.record(end + messageHopMs, 1, 'reply', job.id, job.name + ' · ' + stored + ' MiB staged', 4);
		if (reply) reply.departed = end;
	}
	if (job.abortedAt === undefined) return;
	const box = batch.boxes?.[job.id - 1];
	const saved = job.staging.findLast((v) => v.operation === 'stage' && !v.refused);
	const removed = job.staging.findLast((v) => v.operation === 'delete' && !v.refused);
	const bytes = saved?.stored ?? 0;
	const request = box &&
		requestSlip(job.start, 'Create', 'Package', 'Job ' + job.id, box.payload.slice(0, job.bytes / chunk));
	const parts = box?.payload.slice(0, bytes / chunk) ?? [];

	// A disconnect, the last flush, and the delete are distinct events.
	// The two SQL observations add no work, return trip or packet loss.
	let outcome: Mark | undefined;
	if (saved && bytes) {
		const stored = tape.record(
			Math.max(job.abortedAt, saved.end), 4, 'write', job.id,
			removed ? job.name + ' · ' + bytes + ' MiB staged' :
				job.name + ' disconnected · ' + bytes + ' MiB left on disk',
		);
		if (!stored) return;
		stored.completesService = true;
		stored.stockKey = job.id;
		if (request) {
			stored.stage = 'Stored';
			stored.request = request;
			Object.assign(stored, inspectOrder(removed ? parts : [], parts));
			stored.deliverySummary = stored.text;
		}
		if (!removed) {
			tape.sample('orphan', stored);
			return;
		}
		outcome = tape.record(removed.end, 4, 'write', job.id, job.name + ' · ' + removed.size + ' MiB deleted');
		if (!outcome) return;
		outcome.purge = true;
		outcome.stockKey = job.id;
		outcome.stage = 'Deleted';
		outcome.input = {
			label: 'Stored',
			at: stored.at,
			text: job.name + ' · ' + bytes + ' MiB staged before deletion',
			order: stored.order ?? inspectOrder(parts, parts).order,
		};
	} else {
		// Whole-file buffering discards the body without a SQL visit.
		if (job.staging.length) return;
		outcome = tape.record(job.abortedAt, 1, 'work', job.id, job.name + ' · ' + job.bytes + ' MiB discarded from RAM');
		if (!outcome) return;
		outcome.stage = 'Discarded';
	}
	outcome.completesService = true;
	if (!request) return;
	outcome.request = request;
	outcome.deliverySummary = outcome.text;
	Object.assign(outcome, inspectOrder([], []));
	tape.review = {
		box: outcome,
		onlyHere: true,
		note: 'Disconnect · ' + job.bytes + ' MiB received · nothing left on disk',
	};
}

/** Show the active file and keep the other pocket on an interrupted
 * upload, even when later polls inspect unrelated IDs. This is a view
 * of SQL activity. The upload service owns the data and the grade.
 * Positive addresses identify staged data, negative ones its status
 * row. A lookup before the first status write must return empty. */
function uploadShelf(activity: readonly Mark[]) {
	type Row = NonNullable<Mark['shelf']>[number];
	const receipts = new Set<number>();
	const held = new Map<number, Row>();
	const visible: Row[] = [];
	let compare = false;
	for (const m of activity) {
		if (m.op !== 'write' && m.op !== 'read') continue;
		const key = (m.stockKey ??= -m.key);
		if (key < 0 && m.op === 'write') receipts.add(key);
		const row = { key, version: m.version ?? 1 };
		if (m.purge) held.delete(key);
		else if (key > 0 && m.completesService) {
			compare = true;
			held.set(key, row);
			// Keep the last unrelated file in the working pocket.
			if (visible[0]?.key === key) visible.shift();
			if (visible.length > 1) visible.length = 1;
		} else if (!m.withdrawal && (m.op === 'write' || receipts.has(key))) {
			if (compare) visible[0] = row;
			else if (!visible.some((item) => item.key === key)) {
				if (visible.length === 2) visible.shift();
				visible.push(row);
			}
		}
		const partial = held.size ? held.get(key) ?? held.values().next().value : undefined;
		m.shelf = partial ? [...visible, partial] : visible.slice();
	}
}

export function runUpload(batch: Upload, plan: StationPlan, seed: number, tape: Tape) {
	const api = machine('api', 'app'),
		db = machine('db', 'primary');
	const chunk = 2,
		tick = 250;
	const files = batch.files.map((file, i) => {
		const box = batch.boxes?.[i];
		return box ? { ...file, size: box.payload.length * chunk } : file;
	});
	// Keep every observer's actual intake visit, including those still in
	// flight on the return at close. The journal samples only one observer.
	const unsampled = new Map<PollVisit, { job: Job; sent: number }>();
	const promises = { clients: batch.clients, deadline: batch.due, ackMs: 500, delayMs: 600 };
	const service = uploadService({
		files,
		...promises,
		duration: batch.duration,
		seed,
		linkLoss: batch.linkLoss,
		hopMs: messageHopMs,
		queryWork: 0.15,
		maxWait: 100,
		apiLimit,
		onPollAdmission: (job, sent, slot) => unsampled.set(slot, { job, sent }),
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
	for (const f of files) for (let i = 0; i < (f.cancelAt ?? f.size) / chunk; i++) rounds.add(f.start + i * tick);
	const received = new Map<number, number>();
	for (const at of [...rounds].sort((a, b) => a - b)) {
		service.advanceTo(at + 1);
		for (const job of service.jobs) {
			const before = received.get(job.id) ?? 0;
			if (job.bytes === before) continue;
			received.set(job.id, job.bytes);
			// The refused POST below is itself the last byte arriving at the host.
			if (job.rejected && job.final === at) continue;
			tape.record(at, 1, 'write', job.id, job.name + ' · ' + job.bytes + '/' + job.size + ' MiB', 0);
		}
	}
	service.advanceTo(batch.duration);
	tape.clients = uploadClientReadings(service.jobs, promises);
	showPeak(tape, batch, service.bodyPeak, chunk);
	function statusPath(job: Job, poll: Poll, target = tape) {
		if (!unsampled.delete(poll.api)) return;
		visit(target, job, 1, 0, poll.at, poll.api);
		if (!poll.db) return;
		visit(target, job, 4, 1, poll.api.end, poll.db);
		if (poll.refusedBy) return;
		const label = job.name + ' · Check ID ' + job.id + ' · ' + poll.state;
		const returned = target.record(poll.responded, 1, 'reply', job.id, label, 4);
		if (returned) returned.departed = poll.db.end;
	}
	const activity = new Tape(batch.duration);
	let damaged = 0;
	for (const j of service.jobs) {
		stagingPath(tape, batch, j, chunk);
		const box = batch.boxes?.[j.id - 1];
		const mark = (
			at: number | undefined,
			pad: number,
			op: Parameters<Tape['record']>[2],
			text: string,
			from?: number,
			until?: number,
		) => {
			if (at !== undefined) return tape.record(at, pad, op, j.id, j.name + ' · ' + text, from, until);
		};
		const save = (at: number | undefined, state: JobState, from: number) => {
			const row = mark(at, 4, 'write', state, from);
			if (box && row) {
				row.request = requestSlip(row.at, state === 'Queued' ? 'Create' : 'Update', 'Receipt', 'Job ' + j.id, [
					jobStamp(j.id, state),
				]);
				row.order = row.request.order;
				row.stage = 'Ledger';
				row.contents = 'receipts';
			}
		};
		const post = j.submission;
		if (post && !j.rejected) {
			const label = j.name + ' · Submit upload';
			if (post.start > post.arrive) activity.record(post.arrive, 1, 'wait', j.id, label, undefined, post.start);
			activity.record(post.start, 1, 'work', j.id, label, undefined, post.end);
		}
		const refused = j.rejected && mark(j.final, 1, 'drop', 'Upload refused', 0);
		if (refused && post?.apiFull !== undefined) {
			refused.bufferFull = 'intake';
			refused.text += ' · Server platform full (' + post.apiFull + ')';
			refused.diagnosis = { pad: 1, summary: refused.text };
		}
		if (refused && box) {
			refused.request = requestSlip(j.start, 'Create', 'Package', 'Job ' + j.id, box.payload);
			Object.assign(refused, inspectOrder(box.wanted, []));
			refused.stage = 'Refused';
			tape.sample('ids', refused);
		}
		save(j.queued, 'Queued', 1);
		mark(j.enqueued, 2, 'wait', 'Waiting for a server platform worker', 1, j.startWork);
		const ack = mark(j.ack, 0, 'reply', 'ID ' + j.id + ' issued', 1);
		if (ack && box) {
			const elapsed = ack.at - (j.final ?? Infinity);
			const accepted = j.enqueued !== undefined && j.enqueued <= ack.at;
			ack.request = requestSlip(
				j.start,
				'Create',
				'Package',
				'Job ' + j.id,
				box.payload.slice(0, Math.min(box.payload.length, 1 + Math.floor((ack.at - j.start) / tick))),
			);
			ack.text += accepted ? ' · ' + Math.round(elapsed) + ' ms after upload' : ' · no queued job yet';
			const ticket = jobStamp(j.id);
			ack.contents = 'receipts';
			ack.stage = 'Ledger';
			Object.assign(ack, inspectOrder([ticket], accepted ? [ticket] : [], elapsed, 500));
			if (!accepted || ack.slip?.late) ack.diagnosis = { pad: 1, summary: ack.text };
			if (j.aborted) tape.sample('partial', ack);
			else if (!accepted || ack.slip?.late) tape.sample('ids', ack);
		}
		if (!ack && box && !j.aborted && !j.rejected) {
			const missing = mark(batch.duration, 0, 'drop', 'No ID · still waiting for completion in PostgreSQL');
			if (missing) {
				missing.request = requestSlip(j.start, 'Create', 'Package', 'Job ' + j.id, box.payload);
				Object.assign(missing, inspectOrder([jobStamp(j.id)], []));
				missing.stage = 'Held';
				missing.contents = 'receipts';
				if (j.ready !== undefined && !plan.update)
					missing.diagnosis = { pad: 3, summary: j.name + ' · Ready locally → SQL still Queued' };
				tape.sample('ids', missing);
			}
		}
		const processing = mark(j.startWork, 3, 'work', 'Making preview', 2, j.ready);
		const input = box?.payload[0];
		if (processing && input) {
			processing.kitPart = input.part;
			processing.version = input.revision;
		}
		save(j.running, 'Running', 3);
		const ready = mark(j.ready, 3, 'reply', j.done === undefined ? 'Preview ready locally' : 'Preview ready');
		if (ready && box) {
			ready.request = requestSlip(j.start, 'Create', 'Package', 'Job ' + j.id, box.payload);
			const result = inspectOrder(box.wanted, box.payload.slice(0, j.staged / chunk), ready.at, batch.due);
			Object.assign(ready, result);
			if (!result.slip.complete && !result.slip.late) damaged++;
			if (!tape.review && !batch.clients && j.ack !== undefined && j.queued !== undefined)
				tape.review = {
					box: ready,
					onlyHere: true,
					note:
						'Job ' +
						j.id +
						' · saved ' +
						Math.round(j.queued) +
						' ms · ID ' +
						Math.round(j.ack) +
						' ms · ready ' +
						Math.round(ready.at) +
						' ms',
				};
		}
		save(j.done, 'Completed', 3);
		const seen = batch.clients && j.seen === batch.clients && j.ready !== undefined ? j.lastSeen : undefined;
		const stale =
			box &&
			batch.clients &&
			!seen &&
			j.ready !== undefined &&
			j.latest &&
			j.latest.reply >= j.ready &&
			j.latest.state !== 'Completed'
				? j.latest
				: undefined;
		// Keep one example of each change per job, including recovery after
		// a refusal. Repeated cycles still run on the floor at their real times.
		const examples = new Set<string>();
		let previous = '';
		for (const poll of j.pollLog) {
			if (poll === seen || poll === stale || (poll.state === previous && poll !== j.firstPoll)) continue;
			const change = previous + '/' + poll.state + '/' + (poll.refusedBy ?? '');
			const target = poll === j.firstPoll || !examples.has(change) ? tape : activity;
			examples.add(change);
			previous = poll.state;
			statusPath(j, poll, target);
			const reply = target.record(
				poll.reply,
				0,
				poll.state === '404' || poll.state === '503' ? 'drop' : 'reply',
				j.id,
				j.name + ' · ' + poll.state,
				1,
			);
			if (box && reply) {
				statusReply(reply, j, poll, false);
				// Only the first lookup validates the issued ID. A later refusal
				// remains visible in the trace, but does not invalidate that ID.
				if (!j.aborted && poll === j.firstPoll && j.firstPollOk === false) tape.sample('ids', reply);
			}
		}
		if (seen && j.ready !== undefined) {
			statusPath(j, seen);
			const last = mark(
				seen.reply,
				0,
				'reply',
				'Last judge saw Done after ' + Math.ceil(seen.reply - j.ready) + ' ms',
				1,
			);
			if (box && last) {
				statusReply(last, j, seen, true);
				// The promise runs from local readiness to discovery, across polls.
				last.deliverySummary = last.text;
				if (last.slip?.late) tape.sample('seen', last);
				if (!tape.review?.note)
					tape.review = {
						box: last,
						onlyHere: true,
						note:
							'Job ' +
							j.id +
							' · ready ' +
							Math.round(j.ready) +
							' ms · SQL ' +
							Math.round(j.done!) +
							' ms · seen ' +
							Math.round(seen.reply) +
							' ms',
					};
			}
		} else if (stale) {
			statusPath(j, stale);
			const stuck = mark(
				stale.reply,
				0,
				stale.refusedBy ? 'drop' : 'reply',
				'Worker finished · last check still ' + stale.state,
				1,
			);
			if (stuck) {
				statusReply(stuck, j, stale, true);
				if (!plan.update && j.done === undefined && stale.state === 'Queued')
					stuck.diagnosis = { pad: 3, summary: j.name + ' · Ready locally → SQL still Queued' };
				tape.sample('seen', stuck);
			}
		}
	}
	for (const [slot, { job, sent }] of unsampled) visit(activity, job, 1, 0, sent, slot);
	// Keep object identity for marks shared with the journal. A sampled
	// request still travels and hits its receiving station only once.
	const stations: { activity?: Mark[] }[] = [{ activity: [] }, { activity: [] }, {}, {}, { activity: [] }];
	for (const log of [activity.marks, tape.marks]) for (const m of log) stations[m.pad].activity?.push(m);
	for (const station of stations) station.activity?.sort((a, b) => a.at - b.at);
	uploadShelf(stations[4].activity!);
	tape.fitted = stations;
	const metrics = service.metrics();
	tape.count('ids', metrics['Valid acks within 500 ms']);
	tape.count('ready', metrics['Jobs completed by deadline'] - damaged);
	tape.count('seen', metrics['All dashboards updated within 600 ms (jobs)']);
	tape.count('memory', metrics['Peak API body memory (MiB)']);
	tape.count('orphan', metrics['Orphaned upload data (MiB)']);
	tape.count('partial', metrics['Incomplete uploads accepted']);
}
