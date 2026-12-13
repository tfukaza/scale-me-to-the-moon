import { describe, expect, it } from 'vitest';
import { publishingStarter, type CacheWrites } from '../../../factory/topology';
import { webStation } from '..';
import { makeFloor } from './floor';

/** An app, its database and a cache cabled to both. */
function cached(mode: 'cache-aside' | 'read-through', writes?: CacheWrites, online = (_id: string) => true) {
	const board = publishingStarter(true);
	const cache = board.nodes.find(n => n.kind === 'cache')!;
	cache.cacheMode = mode;
	cache.cacheWrites = writes;
	const floor = makeFloor(board, webStation, online);
	return { floor, cache, db: floor.machine('db1') };
}

describe('CacheStation', () => {
	it('reports a miss to a cache-aside caller, which queries its store and fills the cache', () => {
		const { floor, cache } = cached('cache-aside');
		const cold = floor.request();
		expect(cold).toMatchObject({ ok: true, version: 1, cacheLookup: { outcome: 'cold' } });
		expect(floor.hops.map(hop => hop.node)).toEqual(['app1', cache.id, 'db1']);
		expect(floor.hops[2]).toMatchObject({ via: 'app1', cache: cache.id });
		expect(floor.cache(cache.id).size).toBe(1);
		const warm = floor.request();
		expect(warm).toMatchObject({ ok: true, version: 1, cacheLookup: { outcome: 'hit' } });
		expect(floor.hops).toHaveLength(5);
		expect(floor.host.cacheMeter(cache.id)).toMatchObject({ hits: 1, misses: 1 });
	});

	it('fetches its own misses when it reads through, and keeps a copy on the way back', () => {
		const { floor, cache } = cached('read-through');
		floor.request();
		expect(floor.hops[2]).toMatchObject({ node: 'db1', via: cache.id, cache: cache.id });
		expect(floor.hops[2].aside).toBeUndefined();
		expect(floor.request().cacheLookup?.outcome).toBe('hit');
	});

	it('treats a copy past its lifetime as a miss', () => {
		const { floor, cache } = cached('read-through');
		cache.cachePolicy = { ttl: 1, entries: 32 };
		floor.request('read', 0, 0);
		const late = floor.request('read', 0, 5000);
		expect(late.cacheLookup?.outcome).toBe('expired');
		expect(floor.host.cacheMeter(cache.id)).toMatchObject({ hits: 0, misses: 2 });
		expect(floor.host.cacheMeter(cache.id).expired).toBeGreaterThan(0);
	});

	it('evicts its oldest copy when it is full', () => {
		const { floor, cache } = cached('read-through');
		cache.cachePolicy = { ttl: 8, entries: 2 };
		for (const key of [1, 2, 3]) floor.request('read', key);
		expect([...floor.cache(cache.id).keys()]).toEqual(['db1/2', 'db1/3']);
		expect(floor.host.cacheMeter(cache.id).evicted).toBe(1);
	});

	it('writes behind: acknowledges the edit at once and writes it to the database at its next flush', () => {
		const { floor, cache, db } = cached('read-through', 'behind');
		expect(floor.request('edit')).toMatchObject({ ok: true, committed: true, version: 2 });
		expect(floor.records.read(db, 0)?.version).toBe(1);
		expect(floor.buffer(cache.id).size).toBe(1);
		// Readers are served the unwritten edit from the cache.
		expect(floor.request()).toMatchObject({ version: 2, cacheLookup: { outcome: 'hit' } });
		floor.stations.wake(500);
		floor.run();
		expect(floor.records.read(db, 0)?.version).toBe(1);
		floor.stations.wake(1000);
		floor.run();
		expect(floor.records.read(db, 0)?.version).toBe(2);
		expect(floor.buffer(cache.id).size).toBe(0);
	});

	it('keeps an undelivered edit for its next flush unless a newer edit replaced it', () => {
		const { floor, cache } = cached('read-through', 'behind');
		const cable = { ...floor.host.graph.hop(cache.id, 'db1'), installation: 'an-earlier-cable' };
		const older = { writer: 'db1', dataset: 'db1', key: 0, record: { version: 2 }, since: 0 };
		const newer = { ...older, record: { version: 3 }, since: 400 };
		floor.buffer(cache.id).set('db1/0', newer);
		floor.stations.dispatch(1004, { kind: 'flush', write: older, cache: cache.id, cable });
		expect(floor.buffer(cache.id).get('db1/0')).toBe(newer);
		floor.buffer(cache.id).clear();
		floor.stations.dispatch(1004, { kind: 'flush', write: older, cache: cache.id, cable });
		expect(floor.buffer(cache.id).get('db1/0')).toBe(older);
	});

	it('loses its copies and its unwritten edits when the power goes', () => {
		const { floor, cache } = cached('read-through', 'behind');
		floor.request('edit');
		floor.stations.powerLost(cache, 700);
		expect(floor.cache(cache.id).size).toBe(0);
		expect(floor.buffer(cache.id).size).toBe(0);
		expect(floor.lost.map(write => write.record.version)).toEqual([2]);
	});

	it('reports nothing lost when it held no unwritten edits', () => {
		const { floor, cache } = cached('read-through');
		floor.request();
		floor.stations.powerLost(cache, 700);
		expect(floor.cache(cache.id).size).toBe(0);
		expect(floor.lost).toEqual([]);
	});

	it('deletes a copy when its caller invalidates it, unless it is without power', () => {
		const running = cached('cache-aside', 'invalidate');
		running.floor.request();
		expect(running.floor.request('edit')).toMatchObject({ ok: true, version: 2 });
		expect(running.floor.cache(running.cache.id).size).toBe(0);
		expect(running.floor.host.cacheMeter(running.cache.id).invalidated).toBe(1);

		let power = true;
		const dark = cached('cache-aside', 'invalidate', () => power);
		dark.floor.request();
		power = false;
		const fill = { cache: dark.cache.id, dataset: 'db1', key: 0, record: { version: 2 } };
		dark.floor.stations.dispatch(50, { kind: 'evict', cable: dark.floor.host.graph.hop('app1', dark.cache.id), fill });
		expect(dark.floor.cache(dark.cache.id).size).toBe(1);
	});

	it('sets the committed record before the edit is acknowledged when the app writes through', () => {
		const { floor, cache } = cached('cache-aside', 'through');
		const edit = floor.request('edit');
		expect(edit).toMatchObject({ ok: true, version: 2 });
		expect(edit.steps.at(-1)).toMatchObject({ node: cache.id, operation: 'Cache set · key 0' });
		expect(floor.request()).toMatchObject({ version: 2, cacheLookup: { outcome: 'hit' } });
	});

	it('refuses a write-behind edit when it has no primary to write to', () => {
		const board = publishingStarter(true);
		const cache = board.nodes.find(n => n.kind === 'cache')!;
		cache.cacheWrites = 'behind';
		board.links = board.links.filter(([from]) => from !== cache.id);
		const floor = makeFloor(board);
		const edit = floor.request('edit');
		expect(edit.ok).toBe(false);
		expect(edit.failure).toContain('writes edits behind but has no cable to a primary database');
	});
});
