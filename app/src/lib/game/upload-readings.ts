import type { RunEvidence } from './model-run';
import { clientsAt } from './resources/client';
import type { Job, UploadPlan } from './upload-service';

interface Second {
	gets: number;
	posts: number;
	failed: number;
	served: number;
	depth: number;
	busy: number;
}
interface Readings {
	readonly now: number;
	readonly slots: number;
	readonly busy: number;
	readonly refused: number;
	readonly peak: number;
	readonly peakAt: number;
	readonly writes: number;
	readonly rate: number;
	readonly jobs: readonly Job[];
	readonly seconds: readonly Second[];
	depth(): number;
	bucket(at: number): Second;
}

export const ms = (t?: number) => (t === undefined ? '—' : Math.round(t) + ' ms');

/** Each dashboard has its own visit. Without polling, the uploader checks the ID once. */
export function uploadClientReadings(
	jobs: readonly Job[],
	plan: Pick<UploadPlan, 'clients' | 'ackMs' | 'delayMs' | 'deadline'>,
) {
	return jobs.flatMap(job => job.clients.map((visit, index) => {
		const name = job.clients.length > 1
			? (job.clientName ?? job.name + ' · Viewer') + ' ' + (index + 1)
			: job.clientName ?? job.name;
		const receipt = ms(job.profile?.maxReceiptMs ?? plan.ackMs);
		const subject = job.clientName ? ' for ' + job.name : '';
		const promise = 'I need a working ID' + subject + ' within ' + receipt + ' of the final byte.';
		if (!plan.clients) return visit.reading(name, promise, 'My ID worked.');
		const due = job.profile?.maxWaitMs === undefined ? plan.deadline : visit.start + job.profile.maxWaitMs;
		const delay = ms(job.profile?.maxDiscoveryMs ?? plan.delayMs);
		return visit.reading(name,
			promise + ' Show me the result within ' + delay + ' of completion and by ' + ms(due) + '.',
			'I saw the completed job.');
	}));
}

/** Both the benchmark and the live floor read these same job and machine counters. */
export function uploadReadings(p: UploadPlan, state: Readings) {
	const { jobs, seconds, depth, rate, bucket } = state;
	const lag = (j: Job) =>
		j.seen === p.clients && j.observed !== undefined && j.ready !== undefined ? j.observed - j.ready : undefined;
	const valid = (j: Job) =>
		j.final !== undefined &&
		j.ack !== undefined &&
		j.ack >= j.final &&
		j.ack - j.final <= p.ackMs &&
		!j.unknown &&
		j.firstPollOk === true;
	function issue(j: Job) {
		if (j.error) return j.error;
		if (j.unknown) return '404 · The first poll arrived before the job existed. Check when Node.js sends the ack.';
		if (j.aborted)
			return j.staged
				? 'Client disconnected. ' + j.staged + ' MiB remain on disk. This client starts over.'
				: undefined;
		if (j.final !== undefined && j.ack !== undefined && j.ack - j.final > p.ackMs)
			return 'Node.js waited ' + ms(j.ack - j.final) + ' to respond. The client allows 500 ms after the final byte.';
		if (j.firstPollOk === false) return 'The initial status poll was rejected. Check API and database load.';
		if (j.ready !== undefined && j.ready > p.deadline) return 'The worker missed the preview deadline.';
		if (p.clients && (lag(j) ?? 0) > p.delayMs)
			return (
				'Preview ready at ' +
				ms(j.ready) +
				'. The last dashboard saw it at ' +
				ms(j.observed) +
				', ' +
				ms(lag(j)) +
				' later.'
			);
		if (state.now >= p.duration && !j.cancelAt && (!valid(j) || !j.ready || j.seen < p.clients))
			return 'The run ended before all clients could confirm this job.';
	}
	function metrics() {
		let peakDepth = 0;
		for (const sample of seconds) peakDepth = Math.max(peakDepth, sample.depth);
		let acks = 0,
			ready = 0,
			unknown = 0,
			seen = 0,
			delay = 0,
			orphan = 0,
			posts = 0,
			polls = 0,
			last = 0,
			incomplete = 0;
		for (const j of jobs) {
			if (valid(j)) acks++;
			if (j.ready !== undefined) {
				last = Math.max(last, j.ready);
				if (j.ready <= p.deadline) ready++;
			}
			if (j.unknown) unknown++;
			if (j.aborted) {
				orphan += j.staged;
				if (j.ack !== undefined || j.startWork !== undefined) incomplete++;
			}
			if (j.rejected) posts++;
			polls += j.polls;
			const d = lag(j);
			if (d !== undefined) {
				delay = Math.max(delay, d);
				if (d <= p.delayMs) seen++;
			}
		}
		return {
			'Valid acks within 500 ms': acks,
			'Jobs completed by deadline': ready,
			'Unknown job IDs': unknown,
			'All dashboards updated within 600 ms (jobs)': seen,
			'Worst polling delay (ms)': Math.ceil(delay),
			'Peak API body memory (MiB)': state.peak,
			'Staging writes': state.writes,
			'Orphaned upload data (MiB)': orphan,
			'Incomplete uploads accepted': incomplete,
			'Last file ready (ms)': Math.ceil(last),
			'Status requests': polls,
			'Rejected uploads': posts,
			'API rejections': state.refused,
			'API capacity (RPS)': rate,
			'Peak API queue': peakDepth,
		};
	}
	function evidence(): RunEvidence[] {
		const focus = jobs.find((j) => j.rejected) ?? jobs.find((j) => issue(j));
		const problem = focus
			? focus.name + ' · ' + issue(focus)
			: p.memoryLimit && state.peak > p.memoryLimit
				? 'Request buffers reached ' +
					state.peak +
					' MiB at ' +
					ms(state.peakAt) +
					'. Stream chunks to reduce memory use.'
				: undefined;
		let scale = rate;
		for (const sample of seconds) scale = Math.max(scale, sample.posts + sample.gets);
		const order = focus ? [focus, ...jobs.filter((j) => j !== focus)] : jobs;
		return [
			{
				title: 'Upload timeline',
				clients: clientsAt(uploadClientReadings(jobs, p), state.now),
				columns: [
					'File',
					'Body',
					'Final byte',
					'Ack',
					'First poll',
					'Completed',
					'All clients saw completion',
					'API wait',
					'Running',
					'Ack latency',
					'Polling delay',
					'GETs',
				],
				rows: order.map((j) => [
					j.name,
					j.bytes + '/' + j.size + ' MiB',
					ms(j.final),
					ms(j.ack),
					j.firstPoll
						? ms(j.firstPoll.reply) + ' · ' + j.firstPoll.state
						: j.aborted ? 'Disconnected' : j.rejected ? '503' : '—',
					ms(j.ready),
					j.seen === p.clients ? ms(j.observed) : '—',
					ms(j.wait),
					ms(j.startWork),
					ms(j.ack !== undefined && j.final !== undefined && j.ack >= j.final ? j.ack - j.final : undefined),
					ms(lag(j)),
					String(j.polls),
				]),
				issue: problem,
			},
			{
				title: 'API traffic',
				columns: [
					'Second',
					'GET',
					'POST',
					'Served',
					'Rejected',
					'Peak queue',
					'CPU',
					'Capacity',
					'GET %',
					'POST %',
					'Capacity %',
				],
				rows: seconds
					.slice(0, Math.ceil(state.now / 1000))
					.map((s, i) => [
						String(i + 1),
						String(s.gets),
						String(s.posts),
						String(s.served),
						String(s.failed),
						String(s.depth),
						Math.round(s.busy / 10) + '%',
						String(rate),
						String((s.gets * 100) / scale),
						String((s.posts * 100) / scale),
						String((rate * 100) / scale),
					]),
			},
			{
				title: 'Status polls · first dashboard',
				columns: ['File', 'Responses'],
				rows: order.map((j) => [j.name, j.history.join(' → ')]),
			},
			{
				title: 'Live API',
				columns: ['Queue', 'Refused', 'Workers', 'Memory', 'Peak', 'Writes', 'Capacity', 'Active', 'GET', 'POST'],
				rows: [
					[
						String(depth()),
						String(state.refused),
						String(state.busy),
						String(jobs.reduce((a, j) => a + j.buffer, 0)),
						String(state.peak),
						String(state.writes),
						String(rate),
						String(state.slots),
						String(bucket(Math.max(0, state.now - 1)).gets),
						String(bucket(Math.max(0, state.now - 1)).posts),
					],
				],
			},
		];
	}
	return { metrics, evidence };
}
