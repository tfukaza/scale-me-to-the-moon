import type { Model } from './experiment';
import type { RunEvidence, SimulationComponent } from '../game/runtime';
import type { Settings } from './runtime';

const chunkMiB = 2;
export const uploadTick = 250;

interface Upload {
	name: string;
	size: number;
	start: number;
	cancelAt?: number;
	received: number;
	staged: number;
	buffer: number;
	state: 'uploading' | 'aborted' | 'queued' | 'working' | 'ready';
	completeBody?: number;
	receipt?: number;
	poll?: string;
	finish?: number;
	ready?: number;
}

const file = (name: string, size: number, start: number, cancelAt?: number): Upload =>
	({ name, size, start, cancelAt, received: 0, staged: 0, buffer: 0, state: 'uploading' });

function uploadBatch(settings: Settings, files: Upload[]): SimulationComponent<string> {
	const large = settings.batch === 'large';
	const memoryBudget = 8;
	const streaming = settings.transport === 'Stream chunks';
	const queued = settings.mode !== 'Inline';
	const early = settings.mode === 'Before handoff';
	const slots = Number(settings.connectedWorkers ?? 2);
	let stageWrites = 0;
	let peak = 0;
	let memoryFile = '';
	let peakAt = 0;
	let now = 0;

	function completeBody(upload: Upload, time: number) {
		if (!streaming) stageWrites++;
		upload.completeBody = time;
		upload.staged = upload.size;
		upload.buffer = 0;
		upload.state = 'queued';
		if (queued && !early) upload.receipt = time;
	}
	function step(time: number) {
		now = time;
		let held = 0;
		// All active clients deliver one chunk before the service flushes this round.
		for (const upload of files) {
			if (upload.state === 'uploading' && time >= upload.start) {
				const incoming = Math.min(chunkMiB, upload.size - upload.received);
				upload.received += incoming;
				upload.buffer += incoming;
				if (early && upload.receipt === undefined) upload.receipt = time;
			}
			held += upload.buffer;
			if (!memoryFile && held > memoryBudget) memoryFile = upload.name;
		}
		if (held > peak) {
			peak = held;
			peakAt = time;
		}
		for (const upload of files) {
			if (upload.state === 'uploading' && time >= upload.start) {
				if (streaming) {
					stageWrites++;
					upload.staged += upload.buffer;
					upload.buffer = 0;
				}
				if (upload.cancelAt !== undefined && upload.received >= upload.cancelAt) {
					upload.state = 'aborted';
					upload.buffer = 0;
					if (settings.cleanup === 'Discard staged chunks') upload.staged = 0;
				} else if (upload.received === upload.size) completeBody(upload, time);
			}
			if (upload.state === 'working' && time >= upload.finish!) {
				upload.state = 'ready';
				upload.ready = time;
				if (!queued) upload.receipt = time;
			}
		}
		let busy = 0;
		for (const upload of files) if (upload.state === 'working') busy++;
		for (const upload of files) {
			if (busy < slots && upload.state === 'queued') {
				upload.state = 'working';
				upload.finish = time + (large ? 1250 : 1000);
				busy++;
			}
			// The client immediately follows its receipt with GET /jobs/{id}.
			if (upload.receipt === time) upload.poll = upload.state === 'uploading' || upload.state === 'aborted' ? '404 · unknown job' : upload.state;
		}
	}
	const required = files.filter(upload => upload.cancelAt === undefined);
	const deadline = large ? 6000 : 4500;
	const timely = (upload: Upload) => upload.receipt !== undefined && upload.completeBody !== undefined && upload.receipt >= upload.completeBody &&
		upload.receipt - upload.completeBody <= 500 && upload.poll !== undefined && !upload.poll.startsWith('404');
	function issue() {
		const broken = files.find(upload => upload.poll?.startsWith('404'));
		if (broken) return broken.name + ' received an ID before its full body was stored. The first status poll returned 404.';
		const late = required.find(upload => upload.receipt !== undefined && !timely(upload));
		if (late) return late.name + ' waited ' + (late.receipt! - late.completeBody!) + ' ms after its final byte for a receipt.';
		if (large && peak > memoryBudget) return memoryFile + ' pushed concurrent request bodies past the 8 MiB cap. Peak usage reached ' + peak + ' MiB.';
		const partial = files.find(upload => upload.state === 'aborted' && upload.staged > 0);
		if (partial) return partial.name + ' disconnected after ' + partial.received + ' MiB. Its ' + partial.staged + ' MiB of staged data remain on disk.';
		const delayed = required.find(upload => upload.ready === undefined || upload.ready > deadline);
		if (now >= deadline && delayed) return delayed.name + ' missed the processing deadline.';
	}
	const timeLabel = (time?: number) => time === undefined ? '—' : (time / 1000) + ' s';
	return { step, apply() {}, metrics() {
		let timelyReceipts = 0, readyByDeadline = 0, missingJobs = 0, abandoned = 0, incomplete = 0, lastReady = 0;
		for (const upload of files) {
			if (upload.cancelAt === undefined) {
				if (timely(upload)) timelyReceipts++;
				if (upload.ready !== undefined) {
					if (upload.ready <= deadline) readyByDeadline++;
					lastReady = Math.max(lastReady, upload.ready);
				}
			}
			if (upload.poll?.startsWith('404')) missingJobs++;
			if (upload.state === 'aborted') abandoned += upload.staged;
			if (upload.state === 'ready' && upload.received !== upload.size) incomplete++;
		}
		return {
			'Pollable receipts within 500 ms of final byte': timelyReceipts,
			'Complete files ready by deadline': readyByDeadline,
			'Receipts with missing job state': missingJobs,
			'Peak API body memory (MiB)': peak,
			'Staging writes': stageWrites,
			'Abandoned staging (MiB)': abandoned,
			'Incomplete files published': incomplete,
			'Last file ready (ms)': lastReady,
		};
	}, evidence(): RunEvidence[] {
		const problem = issue();
		const focus = problem && files.find(upload => problem.startsWith(upload.name));
		const ordered = focus ? [focus, ...files.filter(upload => upload !== focus)] : files;
		return [{
			title: 'Creator receipts and status polls',
			columns: ['File', 'Received', 'Final byte', 'Receipt', 'First GET /jobs/id', 'Ready', 'Abandoned'],
			rows: ordered.map(upload => [upload.name, upload.received + '/' + upload.size + ' MiB', timeLabel(upload.completeBody), timeLabel(upload.receipt),
				upload.poll ?? '—', timeLabel(upload.ready), (upload.state === 'aborted' ? upload.staged : 0) + ' MiB']),
			issue: problem,
		}, { title: 'Body memory at the API', columns: ['Peak', 'At', 'First file across cap', 'Staging writes'],
			rows: [[peak + ' MiB', timeLabel(peakAt), memoryFile || 'Within 8 MiB', String(stageWrites)]] }];
	}, visuals() {
		return [{ label: 'API body memory', detail: 'Peak ' + peak + ' MiB · ' + (streaming ? 'staging chunks' : 'assembling whole files'),
			status: large && peak > memoryBudget ? 'missed' : 'good' },
			...files.map(upload => ({ label: upload.name, detail: upload.received + '/' + upload.size + ' MiB · ' + upload.state }))];
	} };
}

export const uploadIntake: Model = settings => {
	const large = settings.batch === 'large';
	const files = large
		? [file('Keynote.mov', 16, 0), file('Opening.mov', 12, 0), file('Trailer.mov', 16, 250), file('Retake.mov', 16, 250, 6)]
		: [file('Ada.png', 4, 0), file('Bo.png', 4, 250), file('Inez.png', 4, 500), file('Luna.png', 4, 750)];
	const roles = large ? ['Video creator', 'Interrupted upload'] : ['Artist'];
	return {
		...uploadBatch(settings, files), roles,
		practice(role, count) {
			const samples = Array.from({ length: count }, (_, i) => file('Practice ' + (i + 1), large ? 16 : 4, 0,
				role === 'Interrupted upload' ? 6 : undefined));
			const practice = uploadBatch(settings, samples);
			for (let time = 0; time <= 9000; time += uploadTick) practice.step(time);
			return samples.map(upload => upload.state === 'aborted'
				? upload.name + ' · disconnected at ' + upload.received + ' MiB · ' + upload.staged + ' MiB retained'
				: upload.name + ' · first poll ' + (upload.poll ?? 'no receipt') + ' · ' + (upload.ready === undefined ? 'unfinished' : 'ready at ' + upload.ready + ' ms'));
		},
	};
};
