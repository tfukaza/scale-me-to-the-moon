import type { Model } from './experiment';
import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import type { RunEvidence, SimulationComponent } from '../game/runtime';
import { fifo } from '../game/work-queue';
import type { Settings } from './runtime';

/** A client sends one chunk of this size every `uploadTick` ms. */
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

/** A complete file waiting for, or with, a processing worker. */
interface Handoff extends Delivery { readonly upload: Upload }
const round = { kind: 'round' } as const;

/**
 * Files arriving at the API in chunks, staged, and handed to processing workers. Each client sends a chunk on
 * its own cadence and each worker finishes at its own moment, as rounds on the engine's clock.
 */
function uploadBatch(settings: Settings, files: Upload[]): SimulationComponent<string> & { advanceTo(until: number): void } {
	const large = settings.batch === 'large';
	const memoryBudget = 8;
	const streaming = settings.transport === 'Stream chunks';
	const queued = settings.mode !== 'Inline';
	const early = settings.mode === 'Before handoff';
	const processMs = large ? 1250 : 1000;
	const queue = new BrokerQueue<Handoff>({ capacity: Infinity, policy: fifo, ack: 'handoff', deliveries: 1 });
	const workers = new WorkerSlots<Handoff, BrokerQueue<Handoff>>();
	workers.add('worker', [queue], Number(settings.connectedWorkers ?? 2));
	const engine: Engine<typeof round> = new Engine<typeof round>({
		open: () => undefined,
		close() {},
		handle: at => play(at),
	}, 7143, { intervalMs: uploadTick });
	const wakes = new Wakes(at => engine.schedule(at, round));
	for (const upload of files) wakes.at(upload.start);
	let stageWrites = 0;
	let peak = 0;
	let memoryFile = '';
	let peakAt = 0;

	/** The client's next chunk is due now. */
	const sending = (upload: Upload, at: number) =>
		upload.state === 'uploading' && at >= upload.start && (at - upload.start) % uploadTick === 0;
	function completeBody(upload: Upload, time: number) {
		if (!streaming) stageWrites++;
		upload.completeBody = time;
		upload.staged = upload.size;
		upload.buffer = 0;
		upload.state = 'queued';
		queue.admit({ id: files.indexOf(upload) + 1, kind: 'upload', key: upload.name, eligible: time, attempts: 0, state: 'waiting', upload });
		if (queued && !early) upload.receipt = time;
	}
	/** Everything due at `time`: chunks that arrive, the service's flush, work that ends, then free workers taking files. */
	function play(time: number) {
		wakes.begin(time);
		let held = 0;
		// All clients whose chunk is due deliver it before the service flushes this round.
		for (const upload of files) {
			if (sending(upload, time)) {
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
			if (!sending(upload, time)) continue;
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
			else wakes.at(time + uploadTick);
		}
		workers.finish(time, job => {
			queue.settle(job);
			job.upload.state = 'ready';
			job.upload.ready = time;
			if (!queued) job.upload.receipt = time;
		});
		workers.dispatch(time, () => true, job => {
			job.upload.state = 'working';
			job.upload.finish = time + processMs;
			wakes.at(time + processMs);
			return processMs;
		});
		// The client immediately follows its receipt with GET /jobs/{id}.
		for (const upload of files)
			if (upload.receipt === time) upload.poll = upload.state === 'uploading' || upload.state === 'aborted' ? '404 · unknown job' : upload.state;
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
		if (engine.now > deadline && delayed) return delayed.name + ' missed the processing deadline.';
	}
	const timeLabel = (time?: number) => time === undefined ? '—' : (time / 1000) + ' s';
	return { step: time => { engine.advanceTo(time + uploadTick); }, advanceTo: until => { engine.advanceTo(until); }, apply() {}, metrics() {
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
			// A quick try on a fresh copy of the same service: every sample starts at once.
			uploadBatch(settings, samples).advanceTo(9000 + uploadTick);
			return samples.map(upload => upload.state === 'aborted'
				? upload.name + ' · disconnected at ' + upload.received + ' MiB · ' + upload.staged + ' MiB retained'
				: upload.name + ' · first poll ' + (upload.poll ?? 'no receipt') + ' · ' + (upload.ready === undefined ? 'unfinished' : 'ready at ' + upload.ready + ' ms'));
		},
	};
};
