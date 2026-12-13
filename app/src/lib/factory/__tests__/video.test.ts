import { describe, expect, it } from 'vitest';
import { advanceRenderPool, enqueueUploads, RenderFarm, RenderPackets, renderPacketId, type Job } from '../video';
import { Traffic } from '../../game/traffic';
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


describe('the render pool of a floor that keeps its own renders', () => {
	/** `count` films: a one-second preview and a four-second HD copy each. */
	const films = (count: number, at?: number) => {
		const jobs: Job<string>[] = [];
		enqueueUploads(jobs, 1, count, at);
		return jobs;
	};
	const reading = (jobs: Job<string>[]) => jobs.map(job => [job.type, job.worker, job.left, job.done]);

	it('gives each free worker the next render, and finishes one that is due as the stretch ends', () => {
		const jobs = films(2);
		advanceRenderPool(jobs, ['a', 'b'], 'Arrival order', 10, 11);
		expect(reading(jobs)).toEqual([['Preview', 'a', 0, 11], ['HD', 'b', 3, null], ['Preview', null, 1, null], ['HD', null, 4, null]]);
	});

	it('lets a worker go on with the render it holds and take the next one the moment it is done', () => {
		const jobs = films(1, 10.25);
		advanceRenderPool(jobs, ['a'], 'Arrival order', 10, 11);
		expect(reading(jobs)).toEqual([['Preview', 'a', 0.25, null], ['HD', null, 4, null]]);
		advanceRenderPool(jobs, ['a'], 'Arrival order', 11, 12);
		expect(reading(jobs)).toEqual([['Preview', 'a', 0, 11.25], ['HD', 'a', 3.25, null]]);
	});

	it('hands out renders by the policy in force for the stretch', () => {
		const previews = films(2), hd = films(2);
		advanceRenderPool(previews, ['a', 'b'], 'Previews first', 0, 1);
		advanceRenderPool(hd, ['a', 'b'], 'HD first', 0, 1);
		expect(previews.filter(job => job.worker).map(job => job.type)).toEqual(['Preview', 'Preview']);
		expect(hd.filter(job => job.worker).map(job => job.type)).toEqual(['HD', 'HD']);
	});

	it('leaves a render with a worker that is away, and gives it no time', () => {
		const jobs = films(1);
		jobs[0].worker = 'away';
		jobs[0].left = 0.5;
		advanceRenderPool(jobs, ['a'], 'Arrival order', 3, 4);
		expect(reading(jobs)).toEqual([['Preview', 'away', 0.5, null], ['HD', 'a', 3, null]]);
		advanceRenderPool(jobs, ['away', 'a'], 'Arrival order', 4, 5);
		expect(reading(jobs)).toEqual([['Preview', 'away', 0, 4.5], ['HD', 'a', 2, null]]);
	});

	it('puts each render in the record: waiting at the store, across to its worker, there while it renders, and back', () => {
		const traffic = new Traffic();
		const packets = new RenderPackets<string>(traffic, {
			id: job => renderPacketId(job.upload, job.type),
			machine: worker => worker,
			route: (worker, result) => result ? [{ from: worker, to: 'store', latency: 3 }] : [{ from: 'store', to: worker, latency: 3 }],
		});
		const jobs = films(1);
		for (const job of jobs) packets.waiting(job, 'store', 9500);
		const preview = renderPacketId(1, 'Preview'), hd = renderPacketId(1, 'HD');
		expect(preview).not.toBe(hd);
		for (let time = 10; time < 13; time++) {
			for (const job of jobs) if (job.worker === null) packets.waiting(job, 'store', time * 1000);
			advanceRenderPool(jobs, ['a'], 'Arrival order', time, time + 1, packets);
		}
		const of = (id: number) => [
			...traffic.stays.filter(stay => stay.id === id).map(stay => [stay.node, stay.arrive, stay.start, stay.end] as const),
			...traffic.legs.filter(leg => leg.id === id).map(leg => [leg.cable, leg.t0, leg.t1] as const),
		].sort((a, b) => a[1] - b[1]);
		// The preview waited from 9.5 s, was taken at 10 s, rendered for a second and went back.
		expect(of(preview)).toEqual([['store', 9500, 10000, 10000], ['store>a', 10000, 10003], ['a', 10003, 10003, 11000], ['a>store', 11000, 11003]]);
		// The HD copy waited for the worker, and its four seconds there are one stay for each second played.
		expect(of(hd)).toEqual([['store', 9500, 11000, 11000], ['store>a', 11000, 11003], ['a', 11003, 11003, 12000], ['a', 12000, 12000, 13000]]);
		expect(traffic.stays.every(stay => stay.kind === 'job') && traffic.legs.every(leg => leg.kind === 'job' && !leg.lost)).toBe(true);
		expect(traffic.isQueued(preview) || traffic.isQueued(hd)).toBe(false);
	});
});
