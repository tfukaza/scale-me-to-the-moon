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
});
