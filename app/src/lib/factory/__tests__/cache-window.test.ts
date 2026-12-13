import { describe, expect, it } from 'vitest';
import { CacheWindow } from '../cache-window';

describe('CacheWindow', () => {
	it('counts hits and misses within the span', () => {
		const window = new CacheWindow(3);
		window.record(0, true);
		window.record(1, false);
		window.record(1, false);
		expect(window.read(1)).toEqual({ hits: 1, misses: 2 });
	});

	it('forgets seconds that fall out of the span', () => {
		const window = new CacheWindow(3);
		window.record(0, true);
		window.record(3, false);
		expect(window.read(3)).toEqual({ hits: 0, misses: 1 });
		expect(window.read(10)).toEqual({ hits: 0, misses: 0 });
	});

	it('ignores lookups recorded after the second being read', () => {
		const window = new CacheWindow(3);
		window.record(5, true);
		expect(window.read(4)).toEqual({ hits: 0, misses: 0 });
	});
});
