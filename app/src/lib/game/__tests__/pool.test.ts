import { describe, it, expect } from 'vitest';
import { ConnectionPool } from '../pool';

describe('ConnectionPool', () => {
	it('tryAcquire succeeds when available', () => {
		const pool = new ConnectionPool('db-1', 3);
		expect(pool.available).toBe(3);
		expect(pool.tryAcquire()).toBe(true);
		expect(pool.available).toBe(2);
		expect(pool.used).toBe(1);
	});

	it('tryAcquire returns false when at max', () => {
		const pool = new ConnectionPool('db-1', 2);
		expect(pool.tryAcquire()).toBe(true);
		expect(pool.tryAcquire()).toBe(true);
		expect(pool.tryAcquire()).toBe(false);
		expect(pool.isFull).toBe(true);
		expect(pool.used).toBe(2);
		expect(pool.available).toBe(0);
	});

	it('release increases available', () => {
		const pool = new ConnectionPool('db-1', 2);
		pool.tryAcquire();
		pool.tryAcquire();
		expect(pool.available).toBe(0);

		pool.release();
		expect(pool.available).toBe(1);
		expect(pool.used).toBe(1);
		expect(pool.isFull).toBe(false);
	});

	it('mixed acquire/release tracking', () => {
		const pool = new ConnectionPool('db-1', 3);

		pool.tryAcquire(); // used=1
		pool.tryAcquire(); // used=2
		expect(pool.used).toBe(2);
		expect(pool.available).toBe(1);

		pool.release(); // used=1
		expect(pool.used).toBe(1);
		expect(pool.available).toBe(2);

		pool.tryAcquire(); // used=2
		pool.tryAcquire(); // used=3
		expect(pool.isFull).toBe(true);
		expect(pool.tryAcquire()).toBe(false); // still 3

		pool.release(); // used=2
		pool.release(); // used=1
		pool.release(); // used=0
		expect(pool.used).toBe(0);
		expect(pool.available).toBe(3);

		// Release below zero should not go negative
		pool.release();
		expect(pool.used).toBe(0);
		expect(pool.available).toBe(3);
	});
});
