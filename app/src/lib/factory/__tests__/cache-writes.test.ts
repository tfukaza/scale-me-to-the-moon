import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { link, offers, place, starter, type CacheWrites } from '../topology';
import { targetFault } from '../../redundancy/fault';
import type { Trace } from '../workload';

/** One app, its database and a cache. Cache-aside caches are filled by the app; read-through ones fetch their own misses. */
function setup(writes: CacheWrites, mode: 'cache-aside' | 'read-through' = 'cache-aside') {
	const b = starter('connected');
	b.links = b.links.filter(([a, z]) => a !== 'app2' && z !== 'app2');
	const app = b.nodes[2], db = b.nodes[4];
	const cache = place(b, 'cache', 400, 50)!;
	cache.cacheMode = mode;
	cache.cacheWrites = writes;
	link(b, app, cache);
	if (mode === 'read-through' || writes === 'behind') link(b, cache, db);
	const f = new Factory(b, offers[0]);
	const run = (kind: Trace['kind'], headline?: string) => {
		f.customer(kind, headline);
		f.tick('manual');
		return f.lastCustomer!;
	};
	const edit = (headline: string) => {
		run('edit', headline);
		return f.traces.find(t => t.kind === 'edit')!;
	};
	return { b, f, app, db, cache, run, edit };
}

describe('cache write policies', () => {
	it('write-around leaves the old copy cached, so the next read is stale', () => {
		const { run, edit } = setup('around');
		expect(run('read').cacheLookup?.outcome).toBe('cold');
		expect(edit('New').ok).toBe(true);
		expect(run('read')).toMatchObject({ version: 1, expected: 2, stale: true, cacheLookup: { outcome: 'hit' } });
	});
	it('invalidate deletes the copy after the commit, so the next read misses and is fresh', () => {
		const { f, cache, run, edit } = setup('invalidate');
		run('read');
		expect(edit('New').ok).toBe(true);
		expect(f.cacheSnapshot(cache.id).invalidated).toBe(1);
		expect(run('read')).toMatchObject({ version: 2, stale: false, cacheLookup: { outcome: 'cold' } });
		expect(run('read')).toMatchObject({ version: 2, cacheLookup: { outcome: 'hit' } });
	});
	it('write-through from the app sets the new copy before acknowledging, at the cost of a second trip', () => {
		const around = setup('around');
		around.run('read');
		const plain = around.edit('New');
		const { run, edit, cache } = setup('through');
		run('read');
		const through = edit('New');
		expect(through.ok).toBe(true);
		expect(through.steps.at(-1)?.node).toBe(cache.id);
		expect(through.ms).toBeGreaterThan(plain.ms);
		expect(run('read')).toMatchObject({ version: 2, stale: false, cacheLookup: { outcome: 'hit' } });
	});
	it('write-through a read-through cache commits through the cache and refreshes its copy', () => {
		const { f, run, edit, cache, db } = setup('through', 'read-through');
		run('read');
		const through = edit('New');
		expect(through.ok).toBe(true);
		expect(through.steps.map(s => s.node)).toEqual(expect.arrayContaining([cache.id, db.id]));
		expect(f.flow.get(cache.id + '>' + db.id)).toBeGreaterThan(0);
		expect(run('read')).toMatchObject({ version: 2, stale: false, cacheLookup: { outcome: 'hit' } });
	});
	it('write-behind acknowledges from the cache and writes the database at the next flush', () => {
		const { f, b, cache, db, run, edit } = setup('behind');
		const buffered = edit('New');
		expect(buffered).toMatchObject({ ok: true, version: 2, committed: true });
		expect(buffered.steps.at(-1)?.node).toBe(cache.id);
		expect(f.cacheSnapshot(cache.id).unwritten).toBe(1);
		expect(f.condition(cache.id)).toBe('1 edit not yet in the database');
		// The author's reread goes to the primary here and finds the edit has not arrived yet.
		expect(f.lastCustomer).toMatchObject({ kind: 'author', version: 1, expected: 2 });
		f.tick('manual');
		expect(f.cacheSnapshot(cache.id).unwritten).toBe(0);
		// Without the cache, readers now get the flushed edit from the primary.
		b.links = b.links.filter(([a, z]) => !(a === b.nodes[2].id && z === cache.id));
		expect(run('read')).toMatchObject({ version: 2, stale: false });
		expect(run('read').steps.at(-1)?.node).toBe(db.id);
	});
	it('write-behind coalesces repeated edits into one database write', () => {
		const { f, cache, edit, run } = setup('behind');
		cache.flushMs = 5000;
		edit('First');
		edit('Second');
		expect(f.cacheSnapshot(cache.id).unwritten).toBe(1);
		expect(run('read')).toMatchObject({ version: 3, cacheLookup: { outcome: 'hit' } });
	});
	it('a cache that goes down restarts empty and loses the edits it had not written', () => {
		const { f, cache, edit, run } = setup('behind');
		cache.flushMs = 5000;
		edit('Saved');
		expect(f.cacheSnapshot(cache.id).unwritten).toBe(1);
		f.surges.incident = { ...targetFault(cache.id, cache.label, f.time - 1, 4), kind: 'app-outage', seed: 1 };
		f.tick('manual');
		expect(f.cacheSnapshot(cache.id)).toMatchObject({ unwritten: 0, resident: 0 });
		expect(f.events.some(e => e.text.includes('lost 1 saved edit'))).toBe(true);
		f.surges.incident = null;
		cache.cacheWrites = 'around';
		// The acknowledged edit never reached the database: readers still see version 1.
		expect(run('read')).toMatchObject({ version: 1, stale: true });
	});
	it('refuses write-behind on a cache with no database to write to', () => {
		const { b, cache, edit } = setup('behind');
		b.links = b.links.filter(([a, z]) => !(a === cache.id && z === b.nodes[4].id));
		expect(edit('Lost').failure).toContain('no cable to a primary database');
	});
	it('wipes cached copies when a cache goes offline, whatever its write policy', () => {
		const { f, cache, run } = setup('around');
		run('read');
		expect(f.cacheSnapshot(cache.id).resident).toBe(1);
		f.surges.incident = { ...targetFault(cache.id, cache.label, f.time - 1, 3), kind: 'app-outage', seed: 1 };
		f.tick('manual');
		f.surges.incident = null;
		expect(run('read').cacheLookup?.outcome).toBe('cold');
	});
});
