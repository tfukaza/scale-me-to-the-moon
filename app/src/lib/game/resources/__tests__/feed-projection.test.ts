import { it, expect } from 'vitest';
import { FeedProjection } from '../feed-projection';
it('merges recent posts with delayed deliveries and de-duplicates repeat deliveries', () => {
	const data = new FeedProjection([1, 10], 1);
	expect(data.publish(0, 1)).toBe(1);
	expect(data.publish(1, 2)).toBe(0);
	expect(data.read(0)).toEqual({ result: [2], expected: [2, 1], lookups: 2 });
	data.deliver(0, 1);
	data.deliver(0, 1);
	expect(data.read(0).result).toEqual([2, 1]);
	expect(data.read(1).result).toEqual([2]);
});

it('merges a partially filled tray and charges only the selected source on each pass', () => {
	const data = new FeedProjection([1, 2], 1, { list: true, above: 1 }, 3, undefined, {
		key: 'revision',
		index: 'owner',
		distribute: [0],
		fetch: [0, 1],
	});
	data.publish(0, 21);
	data.deliver(0, 21);
	data.publish(1, 22);
	const saved = data.read(0, undefined, undefined, undefined, 'list');
	expect(saved).toMatchObject({ result: [21], lookups: 1, scanned: 1 });
	let duplicates = 0;
	const page = data.read(0, undefined, (n) => (duplicates += n), undefined, 'direct', saved.result);
	expect(page).toMatchObject({ result: [22, 21], lookups: 2, scanned: 0 });
	expect(saved.result).toEqual([21]);
	expect(duplicates).toBe(1);
});
