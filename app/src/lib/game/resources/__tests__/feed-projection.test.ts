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
