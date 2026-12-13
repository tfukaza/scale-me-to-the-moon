import { describe, expect, it } from 'vitest';
import { Connections } from '../connections';
import { MediaJobs, queueCapacity, slotsPerLevel, type MediaJob } from '../media-jobs';
import type { Board, Machine } from '../topology';

const machine = (id: string, kind: Machine['kind'], level = 1): Machine => ({ id, kind, label: id, x: 0, y: 0, level });
function floor(level: number): Board {
	return { nodes: [machine('q', 'broker'), machine('ffmpeg', 'encoder', level), machine('s3', 'object')],
		links: [['q', 'ffmpeg', 'w1'], ['ffmpeg', 's3', 'w2']], authorPrimary: true, replicaShare: 0 };
}
const job = (id: number): MediaJob => ({ id, kind: 'transcode', key: id, eligible: 0, attempts: 0, state: 'waiting', sizeMB: 100, origin: 0 });

describe('MediaJobs', () => {
	it('refuses jobs once the queue is full', () => {
		const jobs = new MediaJobs(() => 1);
		const queue = jobs.queue('q');
		for (let i = 0; i < queueCapacity; i++) expect(queue.admit(job(i))).toBe(true);
		expect(queue.admit(job(queueCapacity))).toBe(false);
	});
	it('gives each worker level its slots and leaves the rest waiting', () => {
		const jobs = new MediaJobs(() => 1), board = floor(2);
		jobs.sync(board, new Connections(board));
		for (let i = 0; i < 6; i++) jobs.queue('q').admit(job(i));
		jobs.dispatch(0, () => 500);
		expect(jobs.busy('ffmpeg', 1)).toBe(2 * slotsPerLevel);
		expect(jobs.depth('q')).toBe(6 - 2 * slotsPerLevel);
		const done: number[] = [];
		jobs.finish(500, finished => done.push(finished.id));
		expect(done).toEqual([0, 1, 2, 3]);
		expect(jobs.busy('ffmpeg', 500)).toBe(0);
	});
	it('puts work under way back in its queue when the workers change', () => {
		const jobs = new MediaJobs(() => 1);
		jobs.sync(floor(1), new Connections(floor(1)));
		jobs.queue('q').admit(job(1));
		jobs.dispatch(0, () => 500);
		expect(jobs.depth('q')).toBe(0);
		jobs.sync(floor(2), new Connections(floor(2)));
		expect(jobs.depth('q')).toBe(1);
	});
	it('runs a worker\'s own slot count per level', () => {
		const board = floor(2);
		board.nodes[1] = { ...board.nodes[1], slots: 1 };
		const jobs = new MediaJobs(() => 1);
		jobs.sync(board, new Connections(board));
		for (let i = 0; i < 4; i++) jobs.queue('q').admit(job(i));
		jobs.dispatch(0, () => 500);
		expect(jobs.busy('ffmpeg', 1)).toBe(2);
	});
	it('lets a worker check its preferred lane first, then lend its slot to the other queue', () => {
		const lanes = (first: string): Board => ({
			nodes: [{ ...machine('finals', 'broker'), lane: 'final' }, { ...machine('previews', 'broker'), lane: 'preview' },
				{ ...machine('node', 'encoder'), slots: 1, first }, machine('s3', 'object')],
			links: [['finals', 'node', 'w1'], ['previews', 'node', 'w2'], ['node', 's3', 'w3']], authorPrimary: true, replicaShare: 0 });
		for (const [first, expected] of [['final', 1], ['preview', 2]] as const) {
			const jobs = new MediaJobs(() => 1), board = lanes(first);
			jobs.sync(board, new Connections(board));
			jobs.queue('finals').admit(job(1));
			jobs.queue('previews').admit(job(2));
			const started: number[] = [];
			jobs.dispatch(0, j => { started.push(j.id); return 500; });
			expect(started).toEqual([expected]);
			// With its preferred queue empty, the node takes the other lane's job.
			jobs.finish(500, () => undefined);
			jobs.dispatch(500, j => { started.push(j.id); return 500; });
			expect(started).toEqual([expected, 3 - expected]);
		}
	});
});
