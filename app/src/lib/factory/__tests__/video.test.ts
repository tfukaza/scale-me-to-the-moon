import { expect, it } from 'vitest';
import { RenderFarm } from '../video';
it('changes early playback while preserving unfinished HD work', () => {
	const fifo = new RenderFarm(),
		preview = new RenderFarm(2, 'Previews first');
	for (let i = 0; i < 24; i++) {
		fifo.step();
		preview.step();
	}
	expect(fifo.checkpoint).toEqual({ previews: 3, hd: 2 });
	expect(preview.checkpoint).toEqual({ previews: 8, hd: 0 });
	while (!preview.finished) preview.step();
	expect(preview.counts).toEqual({ previews: 8, hd: 8 });
});

it('attributes mixed schedules to the applied policies without overwriting the opening result', () => {
	const mixed = new RenderFarm(2, 'Previews first');
	while (mixed.time < 4.25) mixed.step();
	mixed.policy = 'HD first';
	while (mixed.time < 6) mixed.step();
	expect(mixed.checkpoint).toEqual({ previews: 8, hd: 0 });
	expect(mixed.openingPolicy).toBe('Mixed policies');
	expect(mixed.openingTimeline).toEqual([
		{ at: 0, policy: 'Previews first' },
		{ at: 4.25, policy: 'HD first' },
	]);
	mixed.policy = 'Arrival order';
	mixed.step();
	expect(mixed.openingTimeline).toHaveLength(2);

	const timed = new RenderFarm(2, 'Arrival order');
	timed.step();
	timed.policy = 'Previews first';
	while (timed.time < 6) timed.step();
	expect(timed.checkpoint).toEqual({ previews: 8, hd: 1 });
});

it('returns a render to the queue with the work it has left when its worker is taken away', () => {
	const farm = new RenderFarm(2, 'HD first');
	for (let i = 0; i < 6; i++) farm.step();
	// 1.5 s in, both workers are on HD copies with 2.5 s left.
	expect(farm.jobs.filter(job => job.worker !== null).map(job => [job.upload, job.type, job.left, job.worker]))
		.toEqual([[1, 'HD', 2.5, 1], [2, 'HD', 2.5, 2]]);
	farm.workers = 1;
	farm.step();
	const second = farm.jobs.find(job => job.upload === 2 && job.type === 'HD')!;
	expect(second).toMatchObject({ worker: null, left: 2.5, done: null });
	farm.workers = 2;
	farm.step();
	// The new worker picks the interrupted copy up where it stopped.
	expect(second).toMatchObject({ worker: 2, left: 2.25 });
	while (second.done === null) farm.step();
	expect(second.done).toBe(1.75 + 2.5);
});

it('plays the same batch whether a design is run live or replayed from its saved changes', () => {
	const farm = new RenderFarm(2, 'Arrival order', 5, 3);
	while (farm.time < 3) farm.step();
	farm.policy = 'Previews first';
	while (farm.time < 9.5) farm.step();
	const replay = RenderFarm.restoreBatch(farm.saveBatch())!;
	expect(replay.jobs).toEqual(farm.jobs);
	expect(replay.checkpoint).toEqual(farm.checkpoint);
	while (!farm.finished) farm.step();
	expect(replay.batchFinishAt()).toBe(farm.time);
});

it('tries a few films on a fresh farm of the same size and policy', () => {
	const farm = new RenderFarm(2, 'Previews first');
	for (let i = 0; i < 9; i++) farm.step();
	expect(farm.testTraffic(5)).toEqual([
		'Film 1 · Preview ready at 1 s', 'Film 2 · Preview ready at 1 s', 'Film 3 · Preview ready at 2 s',
		'Film 4 · Preview ready at 2 s', 'Film 5 · Preview ready at 3 s',
	]);
	expect(new RenderFarm(0).testTraffic(1)).toEqual(['No connected render workers.']);
});

