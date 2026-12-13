import { describe, expect, it } from 'vitest';
import { networkLessons } from '../network-lessons';
import type { Board } from '../../factory/topology';

const board = (): Board => ({
	nodes: [{ id: 'f1', kind: 'client', label: 'Public fiber', x: 0, y: 0, level: 1 }, { id: 'a1', kind: 'app', label: 'Node.js', x: 100, y: 0, level: 1 }],
	links: [['f1', 'a1', 'wire-1']], authorPrimary: true, replicaShare: 0,
});
function exposures(bandwidth: number, buffer: number, depth: number, threads: number, arrivals = 'Sharp burst') {
	return networkLessons.burst({ bandwidth: String(bandwidth), buffer: String(buffer), depth: String(depth), threads: String(threads),
		arrivals, fiberId: 'f1', appId: 'a1' }, board());
}
type Run = ReturnType<typeof exposures>;
/** Samples the run every 50 ms until the clock reads `until`. */
function play(run: Run, until: number, from = 0) {
	for (let at = from; at < until; at += 50) run.step(at);
}
const outcomes = (run: Run) => run.evidence!()[0].rows.map(row => row[4]);
const queues = (run: Run) => {
	const floor = run.floor!()!;
	return floor.board.nodes.map(node => floor.queue(node));
};

describe('the request path on the engine', () => {
	it('shows a refusal at the service when the exposure reaches it, not when it is sent', () => {
		// 128 MB/s sends an exposure every 62.5 ms. Node.js holds four, so the fifth is refused at 312.5 ms.
		const run = exposures(128, 16, 4, 2);
		play(run, 50);
		expect(run.metrics()).toMatchObject({ 'Packets admitted': 16, 'Rejected at server': 0, 'Peak server backlog': 0 });
		expect(new Set(outcomes(run))).toEqual(new Set(['On the way']));
		play(run, 300, 50);
		expect(run.metrics()).toMatchObject({ 'Packets transmitted': 4, 'Rejected at server': 0, 'Peak server backlog': 4 });
		expect(outcomes(run).slice(0, 5)).toEqual(['On time', 'On time', 'Finished after deadline', 'Finished after deadline', 'On the way']);
		play(run, 350, 300);
		expect(run.metrics()).toMatchObject({ 'Rejected at server': 1 });
		expect(outcomes(run)[4]).toBe('Refused at server');
		play(run, 10_000, 350);
		expect(run.metrics()).toMatchObject({ 'Requests completed': 2, 'Finished after deadline': 2, 'Rejected at server': 12, 'Peak server backlog': 4 });
		expect(run.evidence!()[0].issue).toBe('Request 3 · Finished after deadline');
	});

	it('reports what the send buffer and the service hold as the clock passes', () => {
		// 32 MB/s takes 250 ms an exposure, and the buffer has four slots.
		const run = exposures(32, 4, 16, 2);
		play(run, 50);
		expect(queues(run)).toEqual([4, 0]);
		expect(run.metrics()).toMatchObject({ 'Packets admitted': 4, 'Rejected at adapter': 12, 'Peak adapter backlog': 4 });
		play(run, 300, 50);
		expect(queues(run)).toEqual([3, 1]);
		play(run, 1300, 300);
		// All four have crossed; the first finished calibrating at 1250 ms.
		expect(queues(run)).toEqual([0, 3]);
		expect(run.metrics()).toMatchObject({ 'Packets transmitted': 4, 'Requests completed': 1 });
	});

	it('counts an exposure on the cable when it is sent and its acknowledgement when it leaves the service', () => {
		const run = exposures(128, 16, 16, 16);
		let sent = 0, acknowledged = 0, firstAcknowledged = -1;
		for (let at = 0; at < 10_000; at += 50) {
			run.step(at);
			const floor = run.floor!()!;
			sent += floor.flow.get('f1>a1') ?? 0;
			const replies = floor.replyFlow.get('f1>a1') ?? 0;
			if (replies && firstAcknowledged < 0) firstAcknowledged = at;
			acknowledged += replies;
			if (at === 0) expect(floor.flow.get('f1>a1')).toBe(16);
		}
		expect([sent, acknowledged]).toEqual([16, 16]);
		// The first exposure arrives at 62.5 ms and takes a second to calibrate.
		expect(firstAcknowledged).toBe(1050);
	});

	it('reads the same at the end whether it was sampled every 50 ms or in one jump', () => {
		for (const [bandwidth, buffer, depth, threads, arrivals] of [[32, 4, 4, 2, 'Paced'], [64, 8, 8, 8, 'Sharp burst'], [128, 16, 16, 16, 'Paced']] as const) {
			const sampled = exposures(bandwidth, buffer, depth, threads, arrivals), jumped = exposures(bandwidth, buffer, depth, threads, arrivals);
			play(sampled, 10_000);
			jumped.step(9950);
			expect(jumped.metrics()).toEqual(sampled.metrics());
			expect(jumped.evidence!()).toEqual(sampled.evidence!());
			expect(jumped.visuals!()).toEqual(sampled.visuals!());
			const record = (run: Run) => run.floor!()!.traffic!.stays.map(s => [s.id, s.node, s.arrive, s.start, s.end, s.rejected]);
			expect(record(jumped)).toEqual(record(sampled));
		}
	});

	it('tries a burst on a copy of the installation without touching the run', () => {
		const run = exposures(32, 4, 16, 2), control = exposures(32, 4, 16, 2);
		play(run, 500);
		play(control, 500);
		expect(run.practice!('Observatory camera', 1)).toEqual(['1/1 exposures calibrated within 2 s · 0 refused']);
		// Four fit the buffer; two threads finish the first two by 1.5 s and the next two after the deadline.
		expect(run.practice!('Observatory camera', 5)).toEqual(['2/5 exposures calibrated within 2 s · 1 refused']);
		play(run, 10_000, 500);
		play(control, 10_000, 500);
		expect(run.metrics()).toEqual(control.metrics());
	});
});
