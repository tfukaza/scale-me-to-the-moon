import type { RequestOp } from '../../factory/workload';
import { jobsSent } from '../../campaign/class-run';
import type { DispatchReplay, DispatchStop, DispatchTicket } from './dispatch-board';
import type { ArchiveCard, InstallationParts } from './senior-video-line';
import { archiveFailure, traceEnd, type ArchiveOrders } from './senior-video-orders';
import type { Application } from './types';

type Sample = ReturnType<ArchiveOrders['dispatchSamples']>[number];
const ms = (at: number) => Math.round(at) + ' ms';

// These are stops on the same visit. A broker can give work to FFmpeg
// before the crew has even received the acknowledgement.
function ticket(sample: Sample, cutoff: number, batches: ArchiveOrders['batches']): DispatchTicket {
	const { trace: t, input, build, store, marks, host, heldBy } = sample;
	const stops: DispatchStop[] = [];
	function stop(at: number, phase: DispatchStop['phase'], contact: DispatchStop['contact'], text: string,
		pad: number, until?: number, failed = false) {
		if (at > cutoff) return;
		const mark = marks.find(m => m.at === at && m.pad === pad);
		stops.push({ at, phase, contact, text, pad, until, mark, failed, heldBy: phase === 'wait' ? heldBy : undefined });
	}
	const until = traceEnd(t);
	const trip: DispatchTicket = { id: t.id, marks, build, label: 'Model ' + t.key, stops };
	if (t.op === 'count') {
		stop(t.start, 'send', 'branch', 'Batch sent to ClickHouse', 5);
		const posting = batches?.postings.find(p => p.id === t.id);
		if (posting) stop(posting.at, 'commit', 'receiver', 'Counted ' + posting.count + ' stamps', 5);
		stop(until, t.ok ? 'receipt' : 'error', 'receiver', t.ok ? 'Confirmed · oldest stamp ' + ms(until - (t.origin ?? t.start)) : 'No confirmation', 5, undefined, !t.ok);
		trip.label = (t.batch ?? 0) + ' stamps';
		return trip;
	}
	stop(t.start, 'send', 'send', 'Sent', 0);
	const app = t.steps.find(s => s.kind === 'app');
	const { app: cpu } = input;
	if (app && cpu) {
		const port = build && !build.queued ? 'direct' : 'send';
		if (cpu.arrive < cpu.start)
			stop(cpu.arrive, 'wait', port, 'Waiting at ' + app.name, host, Math.min(cutoff, cpu.start));
		if (cpu.end > cpu.start)
			stop(cpu.start, 'app', port, app.name + (app.wait ? ' · waited ' + ms(cpu.start - cpu.arrive) : ' · started'), host, Math.min(cutoff, cpu.end));
	}
	if (build) {
		const { accepted, pickup, encoded, writing, saved, confirmed, receipt, failed, closed } = build;
		if (accepted !== undefined) stop(accepted, 'accept', 'branch', 'RabbitMQ accepted', 3, pickup ?? cutoff);
		if (pickup !== undefined) stop(pickup, 'pickup', 'receiver', 'FFmpeg picked up' +
			(accepted !== undefined ? ' · waited ' + ms(pickup - accepted) : ''), 4, encoded ?? cutoff);
		if (encoded !== undefined) stop(encoded, 'encode', build.queued ? 'receiver' : 'direct',
			build.queued ? 'Encoded' : 'Built inline', build.queued ? 4 : host);
		if (writing !== undefined) stop(writing, 'write', 'output', 'S3 writing', 4, saved ?? cutoff);
		if (saved !== undefined) stop(saved, 'save', 'output', 'Saved in S3', 4);
		if (confirmed !== undefined && confirmed !== saved) stop(confirmed, 'commit', 'receiver', 'S3 confirmed to FFmpeg', 4);
		if (receipt !== undefined) stop(receipt, 'receipt', 'reply',
			(accepted !== undefined ? 'Queue receipt' : 'Save receipt') + ' · ' + ms(receipt - build.sent), 0);
		if (failed !== undefined) {
			const lost = store?.finishedAt === failed;
			stop(failed, 'error', lost ? 'output' : 'reply', lost ? 'Lost after receipt' : archiveFailure(t),
				lost ? 4 : 0, undefined, true);
		}
		if (closed !== undefined) {
			if (accepted === undefined && encoded === undefined) stop(closed, 'close', 'send', 'Awaiting receipt at close', build.app ?? 0);
			else if (accepted !== undefined && pickup === undefined) stop(closed, 'close', 'branch', 'Queued at close', 3);
			else if (encoded === undefined) stop(closed, 'close', 'receiver', 'Encoding at close', 4);
			else if (build.writeRemainingMs !== undefined) {
				const left = Math.round(build.writeRemainingMs * 100) / 100;
				stop(closed, 'close', 'output', 'S3 write · ' + (left || '<0.01') + ' ms left at close', 4);
			} else stop(closed, 'close', 'output', saved !== undefined ? 'Awaiting confirmation at close' : 'S3 pending at close', 4);
		}
		stops.sort((a, b) => a.at - b.at);
		return trip;
	}
	const source = t.steps.at(-1)?.kind;
	const first = t.replies?.[0];
	const missed = source !== 'cache' && t.steps.some(s => s.kind === 'cache');
	if (missed && first && !first.lost) stop(first.at, 'serve', 'branch', 'Redis miss', 2);
	if (!t.ok) {
		stop(until, 'error', 'reply', archiveFailure(t), 0, undefined, true);
	} else {
		const hop = t.replies?.[missed ? 1 : 0];
		if (hop) {
			const via = source === 'cache' || source === 'edge' || source === 'stream';
			const commit = t.op === 'view' ? (input.stream ?? input.primary)?.end : undefined;
			const pad = source === 'stream' ? 5 : source === 'edge' ? 0 : source === 'object' ? 4 : 2;
			stop(commit ?? hop.at, commit !== undefined ? 'commit' : 'serve', via ? 'branch' : 'direct',
				source === 'replica' ? 'Replica B replied' : source === 'stream' ? 'Stamp logged' :
				t.op === 'view' ? 'Counter updated' : hop.from + ' replied', pad);
		}
		stop(until, 'receipt', 'reply', (t.op === 'view' ? 'Receipt' : 'Copy delivered') + ' · ' + ms(until - t.start), 0);
	}
	stops.sort((a, b) => a.at - b.at);
	return trip;
}

/** The two hosts share the same outgoing cables. Resolve the controls
 * by typed equipment, independent of translated labels and socket order. */
export function archiveDispatch(card: Application<ArchiveCard>, orders: ArchiveOrders): DispatchReplay {
	const slot = (key: keyof InstallationParts) => card.sockets.findIndex(s => key in s.parts[0]);
	function traffic(op: RequestOp, background?: RequestOp) {
		const samples = orders.dispatchSamples(op);
		if (background) samples.push(...orders.dispatchSamples(background));
		const tickets = samples.map(s => ticket(s, card.load.seconds * 1000, orders.batches));
		tickets.sort((a, b) => a.stops[0].at - b.stops[0].at);
		const count = card.load.classes.reduce((n, c) => n + (c.op === op ? jobsSent(card.load, c.id) : 0), 0);
		const demand = count ? count < card.load.seconds ? count + ' total' : Math.round(count / card.load.seconds) + '/s' : undefined;
		return { tickets, demand, op };
	}
	const lanes = [
		{
			name: 'Build', cargo: 11, slot: slot('queue'), ...traffic('upload'),
			direct: { name: 'On app', art: 'nodejs' }, branch: { name: 'RabbitMQ', art: 'rabbitmq' },
			receiver: { name: 'FFmpeg', art: 'ffmpeg', slot: slot('workers') },
			output: { name: 'S3', art: 's3' },
			help: 'Build on the app and reply after S3, or reply when the queue accepts the order. Who takes it from there?',
		},
		{
			name: 'Blueprint', cargo: 0, slot: slot('redis'), ...traffic('page'), fallback: true,
			direct: { name: 'Postgres', art: 'postgresql' }, branch: { name: 'Redis', art: 'redis' },
			help: 'Redis keeps copies of popular drawings. A miss still needs PostgreSQL. Tap Redis to move the copies between sites.',
		},
		{
			name: 'Download', cargo: 7, slot: slot('edge'), ...traffic('segment'), fallback: true,
			direct: { name: 'S3', art: 's3' }, branch: { name: 'CDN', art: 'cloudflare' },
			help: 'A CDN hit supplies the package before the app sees the request. A miss still needs S3.',
		},
		{
			name: 'Stamp', cargo: 6, slot: slot('log'), batches: orders.batches, ...traffic('view', 'count'),
			direct: { name: 'SQL row', art: 'postgresql' }, branch: { name: 'Kafka', art: 'kafka' },
			receiver: { name: 'ClickHouse', art: 'clickhouse', slot: slot('report') },
			help: 'Update one locked row per stamp or log each arrival. A log receipt can arrive before a batch changes the totals.',
		},
	] as const;
	const focus = card.review === 'replica' ? 'page' : card.review === 'store' ? 'upload' : card.review;
	return {
		lanes, initial: Math.max(0, lanes.findIndex(lane => lane.op === focus && lane.demand)),
		capacity: [
			{ name: 'Server platform', art: 'nodejs', slot: slot('app') },
			{ name: 'Server platform 2', art: 'nodejs', slot: slot('spare'), optional: true },
			{ name: 'Primary', art: 'postgresql', slot: slot('writer') },
			{ name: 'Replica', art: 'postgresql-replica', slot: slot('reader'), optional: true },
		],
	};
}
