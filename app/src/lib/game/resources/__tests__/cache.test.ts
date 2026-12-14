import { expect, it } from 'vitest';
import { fill, lookup } from '../cache';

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
