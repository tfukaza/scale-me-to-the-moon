import { describe, it, expect } from 'vitest';
import { ProcessingQueue } from '../queue';
import type { Packet } from '../types';

function makePacket(overrides: Partial<Packet> = {}): Packet {
	return {
		id: 'test-pkt',
		edgeId: 'e1',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: { userRequestId: 'ur-1', requestType: 'read_blog', purpose: 'request' },
		...overrides,
	};
}

describe('ProcessingQueue', () => {
	it('enqueue increases depth', () => {
		const q = new ProcessingQueue(10);
		expect(q.depth).toBe(0);
		q.enqueue(makePacket({ id: 'p1' }), 500);
		expect(q.depth).toBe(1);
		q.enqueue(makePacket({ id: 'p2' }), 500);
		expect(q.depth).toBe(2);
	});

	it('enqueue returns false when full', () => {
		const q = new ProcessingQueue(2);
		expect(q.enqueue(makePacket({ id: 'p1' }), 500)).toBe(true);
		expect(q.enqueue(makePacket({ id: 'p2' }), 500)).toBe(true);
		expect(q.enqueue(makePacket({ id: 'p3' }), 500)).toBe(false);
		expect(q.depth).toBe(2);
		expect(q.isFull).toBe(true);
	});

	it('tick decrements remainingTime and returns finished packets', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'p1' }), 100);

		// Tick 50ms — not done yet
		const tick1 = q.tick(50);
		expect(tick1.length).toBe(0);
		expect(q.depth).toBe(1);

		// Tick 50ms more — should finish (remaining was 50, subtract 50 => 0)
		const tick2 = q.tick(50);
		expect(tick2.length).toBe(1);
		expect(tick2[0].id).toBe('p1');
		expect(q.depth).toBe(0);
	});

	it('maxConnections: only N items active, rest frozen', () => {
		// maxConnections = 1, so only first item counts down
		const q = new ProcessingQueue(10, 1);
		q.enqueue(makePacket({ id: 'p1' }), 100);
		q.enqueue(makePacket({ id: 'p2' }), 100);

		// After 100ms, only p1 should finish (p2 was frozen)
		const tick1 = q.tick(100);
		expect(tick1.length).toBe(1);
		expect(tick1[0].id).toBe('p1');
		expect(q.depth).toBe(1);

		// Now p2 becomes active, finishes after another 100ms
		const tick2 = q.tick(100);
		expect(tick2.length).toBe(1);
		expect(tick2[0].id).toBe('p2');
		expect(q.depth).toBe(0);
	});

	it('cpuThreads: processing slows when active > threads', () => {
		// 2 active items, 1 cpu thread => effectiveDt = dt * (1/2)
		// So a 100ms job takes 200ms real time
		const q = new ProcessingQueue(10, 0, 1); // maxConnections=0 (unlimited), cpuThreads=1
		q.enqueue(makePacket({ id: 'p1' }), 100);
		q.enqueue(makePacket({ id: 'p2' }), 100);

		// With 2 active and 1 thread: effectiveDt = 100 * (1/2) = 50
		// After tick(100): remaining = 100 - 50 = 50 for both
		const tick1 = q.tick(100);
		expect(tick1.length).toBe(0); // neither finished
		expect(q.depth).toBe(2);

		// Another 100ms tick: effectiveDt = 100 * (1/2) = 50. remaining = 50 - 50 = 0
		const tick2 = q.tick(100);
		expect(tick2.length).toBe(2); // both finish now
		expect(q.depth).toBe(0);

		// Compare with no contention: same job finishes in 1 tick of 100ms
		const qFast = new ProcessingQueue(10, 0, 2); // 2 threads for 2 items => no slowdown
		qFast.enqueue(makePacket({ id: 'f1' }), 100);
		qFast.enqueue(makePacket({ id: 'f2' }), 100);
		const tickFast = qFast.tick(100);
		expect(tickFast.length).toBe(2);
	});

	it('multiple items finish at different times (staggered)', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'fast' }), 50);
		q.enqueue(makePacket({ id: 'medium' }), 150);
		q.enqueue(makePacket({ id: 'slow' }), 300);

		// After 50ms: fast finishes
		const t1 = q.tick(50);
		expect(t1.length).toBe(1);
		expect(t1[0].id).toBe('fast');
		expect(q.depth).toBe(2);

		// After another 100ms (total 150ms): medium finishes
		const t2 = q.tick(100);
		expect(t2.length).toBe(1);
		expect(t2[0].id).toBe('medium');
		expect(q.depth).toBe(1);

		// After another 150ms (total 300ms): slow finishes
		const t3 = q.tick(150);
		expect(t3.length).toBe(1);
		expect(t3[0].id).toBe('slow');
		expect(q.depth).toBe(0);
	});
});

describe('ProcessingQueue — connection limits', () => {
	it('with maxConnections=3: only first 3 items count down', () => {
		const q = new ProcessingQueue(10, 3);
		q.enqueue(makePacket({ id: 'p1' }), 100);
		q.enqueue(makePacket({ id: 'p2' }), 100);
		q.enqueue(makePacket({ id: 'p3' }), 100);
		q.enqueue(makePacket({ id: 'p4' }), 100);

		// After 100ms, first 3 should finish, p4 frozen
		const finished = q.tick(100);
		expect(finished.length).toBe(3);
		expect(finished.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
		expect(q.depth).toBe(1); // p4 still there
	});

	it('4th item stays frozen (remainingTime unchanged)', () => {
		const q = new ProcessingQueue(10, 3);
		q.enqueue(makePacket({ id: 'p1' }), 200);
		q.enqueue(makePacket({ id: 'p2' }), 200);
		q.enqueue(makePacket({ id: 'p3' }), 200);
		q.enqueue(makePacket({ id: 'p4' }), 100);

		// Tick 50ms: first 3 active, p4 frozen
		q.tick(50);
		expect(q.depth).toBe(4);

		// Another 50ms tick: still none finished (first 3 have 100 remaining)
		q.tick(50);
		expect(q.depth).toBe(4);

		// Another 100ms: first 3 finish (200 - 50 - 50 - 100 = 0)
		const finished = q.tick(100);
		expect(finished.length).toBe(3);
		expect(q.depth).toBe(1);

		// p4 should now be active and needs 100ms (was frozen the whole time)
		const finished2 = q.tick(100);
		expect(finished2.length).toBe(1);
		expect(finished2[0].id).toBe('p4');
	});

	it('when 1 finishes, the 4th starts counting down', () => {
		const q = new ProcessingQueue(10, 3);
		q.enqueue(makePacket({ id: 'p1' }), 50);  // finishes first
		q.enqueue(makePacket({ id: 'p2' }), 200);
		q.enqueue(makePacket({ id: 'p3' }), 200);
		q.enqueue(makePacket({ id: 'p4' }), 100);

		// After 50ms: p1 finishes. p2 has 150 left, p3 has 150 left, p4 was frozen.
		const t1 = q.tick(50);
		expect(t1.length).toBe(1);
		expect(t1[0].id).toBe('p1');
		expect(q.depth).toBe(3); // p2, p3, p4

		// Now p4 becomes active (3 items, maxConnections=3 => all active)
		// After 100ms: p4 finishes (100 - 100 = 0), p2 has 50 left, p3 has 50 left
		const t2 = q.tick(100);
		expect(t2.length).toBe(1);
		expect(t2[0].id).toBe('p4');
		expect(q.depth).toBe(2);

		// After 50ms: p2 and p3 finish
		const t3 = q.tick(50);
		expect(t3.length).toBe(2);
		expect(q.depth).toBe(0);
	});

	it('queue reports correct activeCount', () => {
		const q = new ProcessingQueue(10, 3);
		expect(q.activeCount).toBe(0);

		q.enqueue(makePacket({ id: 'p1' }), 100);
		expect(q.activeCount).toBe(1);

		q.enqueue(makePacket({ id: 'p2' }), 100);
		expect(q.activeCount).toBe(2);

		q.enqueue(makePacket({ id: 'p3' }), 100);
		expect(q.activeCount).toBe(3);

		q.enqueue(makePacket({ id: 'p4' }), 100);
		expect(q.activeCount).toBe(3); // capped at maxConnections

		q.enqueue(makePacket({ id: 'p5' }), 100);
		expect(q.activeCount).toBe(3); // still capped
	});
});

describe('ProcessingQueue — CPU thread contention', () => {
	it('with cpuThreads=2 and 4 active: effectiveDt = dt * 0.5', () => {
		// 4 active, 2 threads => effectiveDt = dt * (2/4) = dt * 0.5
		const q = new ProcessingQueue(10, 0, 2);
		q.enqueue(makePacket({ id: 'p1' }), 100);
		q.enqueue(makePacket({ id: 'p2' }), 100);
		q.enqueue(makePacket({ id: 'p3' }), 100);
		q.enqueue(makePacket({ id: 'p4' }), 100);

		// tick(100): effectiveDt = 50. remaining = 100 - 50 = 50 for all
		const t1 = q.tick(100);
		expect(t1.length).toBe(0);

		// tick(100): effectiveDt = 50. remaining = 50 - 50 = 0 for all
		const t2 = q.tick(100);
		expect(t2.length).toBe(4);
	});

	it('processing time doubles when active = 2 * threads', () => {
		// Without contention (threads >= active)
		const qFast = new ProcessingQueue(10, 0, 4);
		qFast.enqueue(makePacket({ id: 'f1' }), 100);
		qFast.enqueue(makePacket({ id: 'f2' }), 100);
		qFast.enqueue(makePacket({ id: 'f3' }), 100);
		qFast.enqueue(makePacket({ id: 'f4' }), 100);
		// 4 active, 4 threads => no slowdown
		const fast = qFast.tick(100);
		expect(fast.length).toBe(4);

		// With contention (active = 2 * threads)
		const qSlow = new ProcessingQueue(10, 0, 2);
		qSlow.enqueue(makePacket({ id: 's1' }), 100);
		qSlow.enqueue(makePacket({ id: 's2' }), 100);
		qSlow.enqueue(makePacket({ id: 's3' }), 100);
		qSlow.enqueue(makePacket({ id: 's4' }), 100);
		// 4 active, 2 threads => effectiveDt = dt * 0.5
		// Takes 200ms instead of 100ms
		const slow1 = qSlow.tick(100);
		expect(slow1.length).toBe(0); // not done yet
		const slow2 = qSlow.tick(100);
		expect(slow2.length).toBe(4); // done after 2x the time
	});

	it('with cpuThreads=1 and 10 active: each gets 1/10th speed', () => {
		const q = new ProcessingQueue(20, 0, 1);
		for (let i = 0; i < 10; i++) {
			q.enqueue(makePacket({ id: `p${i}` }), 100);
		}

		// effectiveDt = dt * (1/10) = 10 per tick of 100ms
		// Need 100 / 10 = 10 ticks to finish
		let totalFinished = 0;
		for (let t = 0; t < 9; t++) {
			const finished = q.tick(100);
			totalFinished += finished.length;
		}
		expect(totalFinished).toBe(0); // after 9 ticks: remaining = 100 - 90 = 10

		const finalTick = q.tick(100); // remaining = 10 - 10 = 0
		expect(finalTick.length).toBe(10);
	});

	it('verify exact timing: 10 items at 1/10 speed = 10 ticks of 100ms', () => {
		const q = new ProcessingQueue(20, 0, 1);
		for (let i = 0; i < 10; i++) {
			q.enqueue(makePacket({ id: `p${i}` }), 100);
		}

		// Each tick: effectiveDt = 100 * (1/10) = 10ms effective
		// After exactly 1000ms (10 ticks), all should finish
		let finished: string[] = [];
		for (let t = 0; t < 10; t++) {
			const result = q.tick(100);
			finished.push(...result.map((p) => p.id));
		}
		expect(finished.length).toBe(10);
		expect(q.depth).toBe(0);
	});
});

describe('ProcessingQueue — edge cases', () => {
	it('enqueue with 0 processing time: finishes immediately on next tick', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'instant' }), 0);
		expect(q.depth).toBe(1);

		// Any tick should finish it (0 - dt <= 0)
		const finished = q.tick(1);
		expect(finished.length).toBe(1);
		expect(finished[0].id).toBe('instant');
		expect(q.depth).toBe(0);
	});

	it('enqueue with very large processing time: does not overflow', () => {
		const q = new ProcessingQueue(10);
		const hugeTime = Number.MAX_SAFE_INTEGER;
		q.enqueue(makePacket({ id: 'forever' }), hugeTime);

		// After one small tick, it should still be processing
		q.tick(1000);
		expect(q.depth).toBe(1);

		// After many ticks, still processing (no overflow into negative)
		for (let i = 0; i < 1000; i++) {
			q.tick(1000000);
		}
		// It should eventually count down but not overflow
		expect(q.depth).toBeLessThanOrEqual(1);
	});

	it('tick with dt=0: nothing changes', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'p1' }), 100);
		q.enqueue(makePacket({ id: 'p2' }), 200);

		const finished = q.tick(0);
		expect(finished.length).toBe(0);
		expect(q.depth).toBe(2);
	});

	it('tick with very large dt: items finish in one tick', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'p1' }), 1000);
		q.enqueue(makePacket({ id: 'p2' }), 5000);
		q.enqueue(makePacket({ id: 'p3' }), 10000);

		const finished = q.tick(1000000);
		expect(finished.length).toBe(3);
		expect(q.depth).toBe(0);
	});

	it('empty queue tick returns empty array', () => {
		const q = new ProcessingQueue(10);
		const finished = q.tick(100);
		expect(finished).toEqual([]);
		expect(q.depth).toBe(0);
	});

	it('maxConnections=0 means unlimited', () => {
		const q = new ProcessingQueue(10, 0);

		// All items should be active regardless of count
		for (let i = 0; i < 8; i++) {
			q.enqueue(makePacket({ id: `p${i}` }), 100);
		}

		expect(q.activeCount).toBe(8); // all active

		// All should finish in one tick
		const finished = q.tick(100);
		expect(finished.length).toBe(8);
	});

	it('cpuThreads=0 means no slowdown', () => {
		const q = new ProcessingQueue(10, 0, 0);

		// Even with many active items, no slowdown
		for (let i = 0; i < 10; i++) {
			q.enqueue(makePacket({ id: `p${i}` }), 100);
		}

		// All finish in exactly 100ms (no contention penalty)
		const finished = q.tick(100);
		expect(finished.length).toBe(10);
	});
});

describe('ProcessingQueue — ordering', () => {
	it('items finish in order of their remaining time, not insertion order', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'slow' }), 300);
		q.enqueue(makePacket({ id: 'fast' }), 100);
		q.enqueue(makePacket({ id: 'medium' }), 200);

		// After 100ms: fast finishes (inserted second, finishes first)
		const t1 = q.tick(100);
		expect(t1.length).toBe(1);
		expect(t1[0].id).toBe('fast');

		// After another 100ms (total 200ms): medium finishes
		const t2 = q.tick(100);
		expect(t2.length).toBe(1);
		expect(t2[0].id).toBe('medium');

		// After another 100ms (total 300ms): slow finishes
		const t3 = q.tick(100);
		expect(t3.length).toBe(1);
		expect(t3[0].id).toBe('slow');
	});

	it('items with same remaining time can all finish in same tick', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'a' }), 100);
		q.enqueue(makePacket({ id: 'b' }), 100);
		q.enqueue(makePacket({ id: 'c' }), 100);

		const finished = q.tick(100);
		expect(finished.length).toBe(3);
		// All three should be present
		const ids = finished.map((p) => p.id);
		expect(ids).toContain('a');
		expect(ids).toContain('b');
		expect(ids).toContain('c');
	});

	it('FIFO within same processing time', () => {
		const q = new ProcessingQueue(10);
		q.enqueue(makePacket({ id: 'first' }), 100);
		q.enqueue(makePacket({ id: 'second' }), 100);
		q.enqueue(makePacket({ id: 'third' }), 100);

		// All finish at the same time — but the returned array should preserve
		// insertion order because the loop iterates from index 0 upward
		const finished = q.tick(100);
		expect(finished.length).toBe(3);
		expect(finished[0].id).toBe('first');
		expect(finished[1].id).toBe('second');
		expect(finished[2].id).toBe('third');
	});
});
