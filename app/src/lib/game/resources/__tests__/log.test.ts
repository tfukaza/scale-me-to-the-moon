import { describe, expect, it } from 'vitest';
import { Log } from '../log';

describe('Log', () => {
	it('tracks independent offsets, retains consumed records for replay, and reports expired offsets', () => {
		const log = new Log();
		for (let id = 1; id <= 8; id++) log.append({ id, at: 0 }, id % 2);
		expect(log.consume('analytics', 8, () => true)).toBe(8);
		expect(log.snapshot().groups.map(group => group.lag)).toEqual([8, 0]);
		expect(log.snapshot().retained).toBe(8);
		log.consume('history', 4, () => true);
		log.replay('history');
		expect(log.snapshot().groups.map(group => group.lag)).toEqual([8, 0]);
		log.expire(20);
		expect(log.consume('history', 8, () => true)).toBe(0);
		expect(log.snapshot().groups[0]).toMatchObject({ skipped: 4, lag: 0 });
	});

	it('keeps records with one key in one partition, in order', () => {
		const log = new Log();
		for (let id = 1; id <= 6; id++) log.append({ id, at: id }, 1);
		const read: number[] = [];
		log.consume('history', 6, record => { read.push(record.id); return true; });
		expect(read).toEqual([1, 2, 3, 4, 5, 6]);
		expect(log.snapshot().partitions).toEqual([{ first: 0, end: 0 }, { first: 0, end: 6 }]);
	});

	it('takes nothing and gives nothing while it is offline', () => {
		const log = new Log();
		log.append({ id: 1, at: 0 }, 0);
		log.online = false;
		expect(log.append({ id: 2, at: 0 }, 0)).toBe(false);
		expect(log.consume('history', 4, () => true)).toBe(0);
		log.online = true;
		expect(log.consume('history', 4, () => true)).toBe(1);
	});

	it('leaves a record in place when its reader does not accept it', () => {
		const log = new Log();
		log.append({ id: 1, at: 0 }, 0);
		expect(log.consume('history', 4, () => false)).toBe(0);
		expect(log.snapshot().groups[0].lag).toBe(1);
	});
});
