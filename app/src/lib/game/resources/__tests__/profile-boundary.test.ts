import { expect, it } from 'vitest';
import { lookup } from '../lookup';
import { StorageRun } from '../storage-run';
import { ConfirmationJoin } from '../workflow';
import { FeedProjection } from '../feed-projection';
import { writeBatch } from '../storage-access';
import { Reservations } from '../reservations';
import { decide } from '../policy';

it('uses the same access paths on unrelated data', () => {
	const items = [{ color: 'blue', size: 'S' }, { color: 'blue', size: 'M' }, { color: 'red', size: 'S' }];
	for (const plan of ['intersect', 'filter', 'composite'] as const) {
		const result = lookup(items, items[0], plan, x => x.color, x => x.size);
		expect(result.found).toEqual([0]);
		expect(result.fetched).toBe(plan === 'filter' ? 2 : 1);
	}
});

it('schedules only requested waves and changing the deadline leaves latency alone', () => {
	function run(deadline: number) {
		const model = new StorageRun([{ store: 'x', request: 'a', result: 'b', work: 10, valid: true }],
			'client', 'app', { waves: [10, 210], count: 2, spacing: 1, duration: 500, interval: 50, deadline }, 11);
		model.engine.advanceTo(500);
		return [model.offered, model.longest, model.good];
	}
	expect(run(26)).toEqual([4, 35, 2]);
	expect(run(35)).toEqual([4, 35, 4]);
});

it('joins any number of distinct prerequisites once per key', () => {
	const join = new ConfirmationJoin(true, ['a', 'b', 'c']);
	expect(['a','unknown','b','a','c','c'].map(field => join.commit({ key: 3, field })))
		.toEqual([false, false, false, false, true, false]);
	expect(writeBatch([1, 2, 3], true, 2).committed).toEqual([]);
	expect(writeBatch([1, 2, 3], false, 2).committed).toEqual([1, 2]);
});

it('reads explicit memberships and page sizes', () => {
	const feed = new FeedProjection([1], 0, undefined, 1, [[55]]);
	feed.publish(0, 1);
	feed.publish(0, 2);
	expect(feed.read(55).result).toEqual([2]);
	expect(feed.read(0).result).toEqual([]);
});

it('reserves independent lanes and evaluates arbitrary role and subject constraints', () => {
	const lanes = new Reservations<string>();
	expect(lanes.reserve('a', 10, 50)).toBe(10);
	expect(lanes.reserve('b', 12, 20)).toBe(12);
	expect(lanes.reserve('a', 14, 10)).toBe(60);
	const actor = { id: '1', roles: ['editor'], authentication: 'authenticated' as const };
	expect(decide({ role: 'editor', subject: '1' }, actor)).toBe('allowed');
	expect(decide({ role: 'editor', subject: '2' }, actor)).toBe('forbidden');
});
