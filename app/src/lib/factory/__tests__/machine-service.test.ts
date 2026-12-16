import { describe, expect, it } from 'vitest';
import { busyLanes, queuedTasks, reserveService, setLanes, type Processor } from '../machine-service';

describe('reserveService cores', () => {
	it('runs one task per core, each at its share of the machine rate', () => {
		const cpu: Processor = { free: 0 };
		setLanes(cpu, 4, 0);
		// 120 tasks/s across four cores: each task takes 4 × 1000 / 120 ms on its core.
		const slots = [0, 1, 2, 3].map(() => reserveService(cpu, 0, 120, Infinity));
		expect(slots.map((slot) => slot !== 'queue' && slot.lane)).toEqual([0, 1, 2, 3]);
		for (const slot of slots) expect(slot).toMatchObject({ start: 0, end: 4000 / 120 });
		expect(busyLanes(cpu, 1)).toBe(4);
		// The fifth waits for the first core to free.
		expect(reserveService(cpu, 0, 120, Infinity)).toMatchObject({ start: 4000 / 120, lane: 0 });
	});

	it('keeps full-load throughput equal to the machine rate', () => {
		const serial: Processor = { free: 0 }, cores: Processor = { free: 0 };
		setLanes(cores, 4, 0);
		let serialEnd = 0, coreEnd = 0;
		for (let i = 0; i < 120; i++) {
			const a = reserveService(serial, 0, 120, Infinity);
			const b = reserveService(cores, 0, 120, Infinity);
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
			const slot = reserveService(cpu, at, 120, Infinity);
			if (typeof slot === 'string') throw new Error('rejected');
			at = slot.end;
		}
		// 12 tasks took three times as long as 12 tasks spread over all four cores would.
		expect(at).toBeCloseTo(12 * 4000 / 120, 6);
	});

	it('counts queued work across cores and resizes without losing queued cores', () => {
		const cpu: Processor = { free: 0 };
		setLanes(cpu, 2, 0);
		for (let i = 0; i < 6; i++) reserveService(cpu, 0, 60, Infinity);
		expect(queuedTasks(cpu, 60, 0)).toBe(4);
		setLanes(cpu, 4, 0);
		expect(cpu.lanes).toHaveLength(4);
		expect(cpu.free).toBe(0);
	});
});

it('never grants free work or changes the next grant when a profile sets an invalid cost', () => {
	const cpu = { free: 15 };
	for (const work of [0, -1, Infinity, NaN])
		expect(() => reserveService(cpu, 10, 1000, Infinity, null, '', work)).toThrow(RangeError);
	expect(reserveService(cpu, 10, 0, Infinity)).toBe('queue');
	expect(reserveService(cpu, 10, 2000, Infinity)).toMatchObject({ start: 15, end: 15.5 });
});

it('shares a hard intake ceiling across cores and releases exact ties before admission', () => {
	const host: Processor = { free: 0, lanes: [0, 0] };
	const submit = (at: number, cost: number, patience = Infinity) =>
		reserveService(host, at, 2000 / cost, patience, undefined, '', 1, 3);
	expect(submit(0, 200)).toMatchObject({ lane: 0, end: 200 });
	expect(submit(0, 10)).toMatchObject({ lane: 1, end: 10 });
	expect(submit(1, 30, 5)).toBe('queue');
	expect(submit(1, 30)).toMatchObject({ lane: 1, start: 10, end: 40 });
	expect(submit(9, 1)).toBe('queue');
	expect(host.lanes).toEqual([200, 40]);
	expect(submit(10, 20)).toMatchObject({ lane: 1, start: 40, end: 60 });
	expect(host.held).toEqual([200, 40, 60]);
});
