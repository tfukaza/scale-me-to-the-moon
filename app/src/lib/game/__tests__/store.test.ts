import { describe, it, expect } from 'vitest';
import { DataStore } from '../store';

describe('DataStore', () => {
	it('write adds entry, usedBytes increases', () => {
		const store = new DataStore(100);
		expect(store.usedBytes).toBe(0);
		expect(store.entryCount).toBe(0);

		store.write('post-1', 10);
		expect(store.usedBytes).toBe(10);
		expect(store.entryCount).toBe(1);

		store.write('post-2', 20);
		expect(store.usedBytes).toBe(30);
		expect(store.entryCount).toBe(2);
	});

	it('write same key does not duplicate', () => {
		const store = new DataStore(100);
		store.write('post-1', 10);
		store.write('post-1', 15);
		expect(store.entryCount).toBe(1);
		// Size should be the new size (old entry removed, new one added)
		expect(store.usedBytes).toBe(15);
	});

	it('read finds existing key', () => {
		const store = new DataStore(100);
		store.write('post-1', 10);
		const entry = store.read('post-1');
		expect(entry).toBeDefined();
		expect(entry!.key).toBe('post-1');
		expect(entry!.size).toBe(10);
	});

	it('read returns undefined for missing key', () => {
		const store = new DataStore(100);
		store.write('post-1', 10);
		expect(store.read('nonexistent')).toBeUndefined();
	});

	it('FIFO eviction: oldest removed when capacity exceeded', () => {
		const store = new DataStore(20, 'fifo');
		store.write('a', 10); // used=10
		store.write('b', 10); // used=20
		store.write('c', 10); // needs eviction: evict 'a', used=20

		expect(store.has('a')).toBe(false);
		expect(store.has('b')).toBe(true);
		expect(store.has('c')).toBe(true);
		expect(store.usedBytes).toBe(20);
	});

	it('LRU eviction: read refreshes position, least recently used evicted first', () => {
		const store = new DataStore(30, 'lru');
		store.write('a', 10); // used=10
		store.write('b', 10); // used=20
		store.write('c', 10); // used=30

		// Read 'a' to refresh it — moves to end of the list
		store.read('a');

		// Now order is: b, c, a (b is least recently used)
		// Write 'd' — must evict 'b' (the LRU entry)
		store.write('d', 10);

		expect(store.has('b')).toBe(false); // evicted
		expect(store.has('a')).toBe(true); // refreshed by read
		expect(store.has('c')).toBe(true);
		expect(store.has('d')).toBe(true);
		expect(store.usedBytes).toBe(30);
	});

	it('usedBytes correct with varied entry sizes', () => {
		const store = new DataStore(100);
		store.write('small', 1);
		store.write('medium', 4);
		store.write('large', 8);
		expect(store.usedBytes).toBe(13);

		// Overwrite 'medium' with different size
		store.write('medium', 2);
		expect(store.usedBytes).toBe(11);
		expect(store.entryCount).toBe(3);
	});
});
