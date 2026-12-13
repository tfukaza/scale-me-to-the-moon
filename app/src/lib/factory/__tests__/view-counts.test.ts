import { describe, expect, it } from 'vitest';
import { rowLockMs, ViewCounts } from '../view-counts';

describe('ViewCounts', () => {
	it('lines up increments of one row and lets other rows go at once', () => {
		const views = new ViewCounts(() => 1);
		expect(views.lockRow('db', 0, 100, 5000)).toBe(100 + rowLockMs);
		expect(views.lockRow('db', 0, 100, 5000)).toBe(100 + 2 * rowLockMs);
		expect(views.lockRow('db', 1, 100, 5000)).toBe(100 + rowLockMs);
	});
	it('gives up without taking the lock when it would come after the deadline', () => {
		const views = new ViewCounts(() => 1);
		views.lockRow('db', 0, 0, 5000);
		expect(views.lockRow('db', 0, 0, rowLockMs - 1)).toBeUndefined();
		expect(views.lockRow('db', 0, 0, 5000)).toBe(2 * rowLockMs);
	});
	it('asks for one batch at a time and hands over what the log held', () => {
		const views = new ViewCounts(() => 1);
		expect(views.append('kafka', 0, 10)).toBe(true);
		expect(views.append('kafka', 0, 20)).toBe(false);
		expect(views.append('kafka', 3, 30)).toBe(false);
		expect(views.held('kafka')).toBe(3);
		expect(views.take('kafka')).toEqual({ count: 3, oldest: 10, videos: 2 });
		expect(views.held('kafka')).toBe(0);
		expect(views.append('kafka', 0, 40)).toBe(true);
	});
});
