import { expect, it } from 'vitest';
import { ServiceQueue } from '../service-queue';
import { createWorld } from '../world';

it('runs a mail workload in FIFO order and evaluates costs when service starts', () => {
	type Job = 'send' | 'scan' | 'receipt';
	type Event = { kind: 'arrive'; job: Job } | { kind: 'slowScanner' | 'complete' };
	const profile = {
		serviceMs: { send: 4, scan: 2, receipt: 1 },
		offered: [{ job: 'send', at: 0 }, { job: 'scan', at: 1 }],
	} as const;
	let scanMs: number = profile.serviceMs.scan;
	const finished: { job: Job; start: number; end: number }[] = [];
	const world = createWorld<null, Event, null>({
		initial: () => null,
		view: () => null,
		handle(_state, event) {
			switch (event.kind) {
				case 'arrive': return queue.enqueue(event.job, world.timeMs);
				case 'slowScanner': scanMs = 5; return;
				case 'complete': return queue.complete(world.timeMs);
			}
		},
	}, 10);
	const queue = new ServiceQueue<Job>((job, start) => ({
		durationMs: job === 'scan' ? scanMs : profile.serviceMs[job],
		complete(end) {
			finished.push({ job, start, end });
			if (job === 'send') queue.enqueue('receipt', end);
		},
	}), at => world.schedule(at, { kind: 'complete' }));

	for (const { at, job } of profile.offered) world.schedule(at, { kind: 'arrive', job });
	world.apply({ kind: 'slowScanner' }, 4);
	world.advanceTo(3);
	expect(queue.depth).toBe(2);
	expect(finished).toEqual([]);
	world.advanceTo(4);
	expect(queue.depth).toBe(2);
	world.advanceTo(10);
	expect(queue.depth).toBe(0);
	expect(finished).toEqual([
		{ job: 'send', start: 0, end: 4 },
		{ job: 'scan', start: 4, end: 9 },
		{ job: 'receipt', start: 9, end: 10 },
	]);
});

it('preserves a burst across queue compaction and can start again after draining', () => {
	const completed: number[] = [];
	const completions: number[] = [];
	const queue = new ServiceQueue<number>(
		job => ({ durationMs: 1, complete: () => { completed.push(job); } }),
		at => completions.push(at),
	);
	const jobs = Array.from({ length: 140 }, (_, id) => id);
	for (const id of jobs) queue.enqueue(id, 0);
	expect(queue.depth).toBe(140);
	for (let index = 0; index < jobs.length; index++) queue.complete(completions[index]);
	expect(completed).toEqual(jobs);
	expect(completions).toEqual(jobs.map(id => id + 1));
	expect(queue.depth).toBe(0);
	queue.enqueue(150, 200);
	expect(completions.at(-1)).toBe(201);
	queue.complete(201);
	expect(completed.at(-1)).toBe(150);
});
