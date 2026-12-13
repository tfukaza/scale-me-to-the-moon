import { describe, expect, it } from 'vitest';
import { ConnectionPool } from '../connection-pool';

function borrow(pool: ConnectionPool, at: number, hold: number) {
	const grant = pool.reserve(at);
	if (grant) pool.commit(grant, grant.start + hold);
	return grant;
}

describe('ConnectionPool', () => {
	it('opens connections lazily and keeps them open', () => {
		const pool = new ConnectionPool(4, 100);
		expect(borrow(pool, 0, 10)).toEqual({ start: 0, slot: -1 });
		expect(borrow(pool, 1, 10)).toEqual({ start: 1, slot: -1 });
		expect(pool.opened).toBe(2);
		// Both returned by 20 ms: the next query reuses an idle connection.
		expect(borrow(pool, 20, 10)?.slot).toBeGreaterThanOrEqual(0);
		expect(pool.opened).toBe(2);
	});

	it('queues callers for the first connection to free when the pool is full', () => {
		const pool = new ConnectionPool(2, 100);
		borrow(pool, 0, 50);
		borrow(pool, 0, 80);
		expect(borrow(pool, 10, 30)?.start).toBe(50);
		expect(pool.waited).toBe(1);
		expect(pool.longestWait).toBe(40);
		// The waiter now holds that connection until 80, so the next caller waits for it too.
		expect(borrow(pool, 20, 10)?.start).toBe(80);
	});

	it('times out a caller that would wait past the limit', () => {
		const pool = new ConnectionPool(1, 20);
		borrow(pool, 0, 100);
		expect(pool.reserve(10)).toBeNull();
		expect(pool.timeouts).toBe(1);
	});

	it('tracks the busiest moment and survives a save', () => {
		const pool = new ConnectionPool(8, 100);
		for (let i = 0; i < 5; i++) borrow(pool, i, 50);
		expect(pool.peakBusy).toBe(5);
		expect(pool.inUse(100)).toBe(0);
		const copy = ConnectionPool.restore(structuredClone(pool.save()));
		expect(copy.opened).toBe(5);
		expect(copy.reserve(10)).toEqual({ start: 10, slot: -1 });
	});

	it('serves equal holds in arrival order and turns away the caller who would wait too long', () => {
		const pool = new ConnectionPool(2, 150);
		const starts = [0, 0, 0, 0, 0].map(at => borrow(pool, at, 100)?.start ?? null);
		// Two run at once, two queue for 100 ms, and the fifth would wait 200 ms.
		expect(starts).toEqual([0, 0, 100, 100, null]);
		expect(pool.waited).toBe(2);
		expect(pool.timeouts).toBe(1);
		expect(pool.longestWait).toBe(100);
		expect(pool.peakBusy).toBe(2);
	});

	it('counts the callers queued for a connection', () => {
		const pool = new ConnectionPool(2, 250);
		for (const at of [0, 0, 10, 20, 30]) borrow(pool, at, 100);
		// 10 and 20 start at 100; 30 starts at 200.
		expect(pool.queued(30)).toBe(3);
		expect(pool.queued(100)).toBe(1);
		expect(pool.queued(200)).toBe(0);
		expect(pool.peakQueued).toBe(3);
		expect(pool.inUse(30)).toBe(2);
	});

	it('keeps its list of queued callers short however long it runs', () => {
		const pool = new ConnectionPool(1, 150);
		for (let at = 0; at < 100_000; at += 60) borrow(pool, at, 100);
		expect(pool.waited).toBeGreaterThan(500);
		expect(pool.save().queue.length).toBeLessThan(8);
	});

	it('restarts its meters at the start of a window', () => {
		const pool = new ConnectionPool(2, 150);
		for (const at of [0, 0, 10, 20, 30]) borrow(pool, at, 100);
		// 10 and 20 wait for 100 ms; 30 would wait until 200 ms and gives up.
		expect([pool.waited, pool.timeouts, pool.longestWait]).toEqual([2, 1, 90]);
		pool.beginWindow(50);
		expect([pool.waited, pool.timeouts, pool.longestWait]).toEqual([0, 0, 0]);
		// At 50 ms both connections are busy and both waiters are still queued.
		expect(pool.peakBusy).toBe(2);
		expect(pool.peakQueued).toBe(2);
		pool.beginWindow(150);
		expect([pool.peakBusy, pool.peakQueued]).toEqual([2, 0]);
	});

	it('closes the connections that free first when it is resized smaller', () => {
		const kept = new ConnectionPool(4, 150), closed = new ConnectionPool(4, 150);
		for (const pool of [kept, closed]) for (const hold of [10, 20, 30, 40]) borrow(pool, 0, hold);
		// Setting the size alone leaves all four open, so the next caller takes the one free at 10 ms.
		kept.size = 2;
		expect(kept.opened).toBe(4);
		expect(kept.reserve(5)?.start).toBe(10);
		closed.resize(2);
		expect(closed.opened).toBe(2);
		expect(closed.reserve(5)?.start).toBe(30);
		// Grown again, it opens new connections at once.
		closed.resize(3);
		expect(closed.reserve(5)).toEqual({ start: 5, slot: -1 });
	});

	it('works on a plain state that can be saved as it is', () => {
		const state = ConnectionPool.fresh(2, 150), pool = ConnectionPool.over(state);
		expect(ConnectionPool.over(state)).toBe(pool);
		for (const at of [0, 0, 10]) borrow(pool, at, 100);
		expect(state).toMatchObject({ size: 2, waitMs: 150, free: [200, 100], queue: [100], waited: 1 });
		// A copy read back from JSON carries on exactly as the original does.
		const copy = ConnectionPool.over(JSON.parse(JSON.stringify(state)));
		expect(borrow(copy, 20, 100)).toEqual(borrow(pool, 20, 100));
		expect(copy.save()).toEqual(pool.save());
	});

	it('keeps an unbounded wait through a save', () => {
		const pool = new ConnectionPool(1, Infinity);
		borrow(pool, 0, 5000);
		const copy = ConnectionPool.restore(JSON.parse(JSON.stringify(pool.save())));
		expect(copy.waitMs).toBe(Infinity);
		expect(copy.reserve(10)?.start).toBe(5000);
	});

	it('restores a save from before pools counted their queue', () => {
		const pool = ConnectionPool.restore(JSON.parse('{"size":1,"waitMs":100,"free":[50],"peakBusy":1,"waited":0,"timeouts":0,"longestWait":0}'));
		expect(borrow(pool, 10, 30)?.start).toBe(50);
		expect(pool.queued(10)).toBe(1);
		expect(pool.peakQueued).toBe(1);
	});
});
