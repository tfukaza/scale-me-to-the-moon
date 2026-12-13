import { describe, expect, it } from 'vitest';
import { ConnectionPool, flatQueryMs } from '../connection-pool';
import { busyLanes, queuedTasks, reserveService, setLanes, type Processor } from '../machine-service';

describe('reserveService cores', () => {
	it('runs one task per core, each at its share of the machine rate', () => {
		const cpu: Processor = { free: 0 };
		setLanes(cpu, 4, 0);
		// 120 tasks/s across four cores: each task takes 4 × 1000 / 120 ms on its core.
		const slots = [0, 1, 2, 3].map(() => reserveService({ processor: cpu }, 0, 120, Infinity));
		for (const slot of slots) expect(slot).toMatchObject({ start: 0, end: 4000 / 120 });
		expect(busyLanes(cpu, 1)).toBe(4);
		// The fifth waits for the first core to free.
		expect(reserveService({ processor: cpu }, 0, 120, Infinity)).toMatchObject({ start: 4000 / 120 });
	});

	it('keeps full-load throughput equal to the machine rate', () => {
		const serial: Processor = { free: 0 }, cores: Processor = { free: 0 };
		setLanes(cores, 4, 0);
		let serialEnd = 0, coreEnd = 0;
		for (let i = 0; i < 120; i++) {
			const a = reserveService({ processor: serial }, 0, 120, Infinity);
			const b = reserveService({ processor: cores }, 0, 120, Infinity);
			if (typeof a !== 'string') serialEnd = Math.max(serialEnd, a.end);
			if (typeof b !== 'string') coreEnd = Math.max(coreEnd, b.end);
		}
		expect(coreEnd).toBeCloseTo(serialEnd, 6);
	});

	it('leaves cores idle when callers send fewer tasks at once than there are cores', () => {
		const cpu: Processor = { free: 0 };
		setLanes(cpu, 4, 0);
		// One caller sending back to back, like a pool of one connection, uses one core at a time.
		let at = 0;
		for (let i = 0; i < 12; i++) {
			const slot = reserveService({ processor: cpu }, at, 120, Infinity);
			if (typeof slot === 'string') throw new Error('rejected');
			at = slot.end;
		}
		// 12 tasks took three times as long as 12 tasks spread over all four cores would.
		expect(at).toBeCloseTo(12 * 4000 / 120, 6);
	});

	it('counts queued work across cores and resizes without losing queued cores', () => {
		const cpu: Processor = { free: 0 };
		setLanes(cpu, 2, 0);
		for (let i = 0; i < 6; i++) reserveService({ processor: cpu }, 0, 60, Infinity);
		expect(queuedTasks(cpu, 60, 0)).toBe(4);
		setLanes(cpu, 4, 0);
		expect(cpu.lanes).toHaveLength(4);
		expect(cpu.free).toBe(0);
	});
});

describe('reserveService connection pool', () => {
	it('lends each piece of work a connection for the flat hold and queues the next behind it', () => {
		const pool = new ConnectionPool(1, 150);
		expect(reserveService({ pool }, 0, 100, Infinity)).toMatchObject({ start: 0, end: flatQueryMs });
		expect(reserveService({ pool }, 20, 100, Infinity)).toMatchObject({ start: flatQueryMs, end: 2 * flatQueryMs });
		expect(pool.waited).toBe(1);
		expect(pool.queued(20)).toBe(1);
	});

	it('reports the pool when the wait for a connection is too long', () => {
		const pool = new ConnectionPool(1, 150);
		reserveService({ pool }, 0, 100, Infinity);
		reserveService({ pool }, 0, 100, Infinity);
		// The third would start at 200 ms, past the 150 ms its caller waits.
		expect(reserveService({ pool }, 0, 100, Infinity)).toBe('pool');
		expect(pool.timeouts).toBe(1);
		expect(pool.inUse(150)).toBe(1);
	});
});
