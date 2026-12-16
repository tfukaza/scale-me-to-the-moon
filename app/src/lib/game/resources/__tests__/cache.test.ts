import { expect, it } from 'vitest';
import { CacheService, fill, lookup } from '../cache';

it('queues point operations behind a multi-key fill on the same cache port', () => {
	const cache = new CacheService();
	expect(cache.reserve(4.5, 3)).toEqual({ start: 4.5, end: 7.5 });
	for (const invalid of [0, 0.5, -1, Infinity]) expect(() => cache.reserve(5, invalid)).toThrow(RangeError);
	expect(cache.reserve(5)).toEqual({ start: 7.5, end: 8.5 });
	expect(cache.reserve(11)).toEqual({ start: 11, end: 12 });
});

it.each([false,true])('enforces availability, expiry and eviction across payload types (FIFO %s)', fifo => {
	for (const value of [[1,2], '/trailer', {version:1}]) {
		const cache = new Map<string, {available:number; expires:number; value:typeof value}>();
		const entry = {available:10, expires:100, value};
		for (const key of ['a','b']) fill(cache,key,entry,0,2);
		expect(lookup(cache,'a',9,fifo)).toBeUndefined();
		expect(lookup(cache,'a',10,fifo)?.value).toEqual(value);
		fill(cache,'c',entry,20,2);
		expect(cache.has('a')).toBe(!fifo);
		expect(lookup(cache,'c',100)).toBeUndefined();
	}
});
