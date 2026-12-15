import { expect, it } from 'vitest';
import { FeedService, type FeedPage, type FeedLoad, type FeedTiming } from '../feed-service';
import type { FeedSource } from '../../game/resources/feed-projection';

// Two sensor histories. One is replicated into subscribers' logs, the other
// is available by polling a shared stream. A full local log may still be old.
function watch(first?: FeedSource, changes: Partial<FeedTiming & FeedLoad> = {}, ttl?: number) {
	const pages: FeedPage[] = [];
	const service = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{
			input: 'subscribers',
			app: 'service',
			db: 'history',
			queue: 'updates',
			worker: 'push',
			cache: ttl === undefined ? undefined : { id: 'cache', ttl, invalidate: false },
		},
		{
			audiences: [1, 3],
			writers: [0],
			burst: 1,
			first: 200,
			spacing: 1200,
			duration: 1500,
			visitsAfter: 600,
			deadline: 200,
			pageSize: 2,
			order: 'revision',
			program: { key: 'revision', index: 'owner', distribute: [0], fetch: [1] },
			...changes,
		},
		1,
		{ list: true, above: 1, first },
		7143,
		(page) => pages.push(page),
	);
	const finish = () => {
		service.advanceTo(1500);
		const { traffic } = service.floor();
		const stays = traffic.stays.filter((s) => s.node === 'history' && s.kind === 'read');
		return { pages, stays, metrics: service.metrics(), traffic };
	};
	return { pages, service, finish };
}

it('charges one batched query or two sequential trips to the same lane, with exactly one customer reply', () => {
	const batch = watch().finish();
	expect(batch.pages[0]).toMatchObject({ sent: 800, at: 838, received: [3, 2] });
	expect(batch.pages[0].chain).toBeUndefined();
	expect(batch.stays.map((s) => [s.start, s.end])).toEqual([[810, 830]]);
	const serial = watch('direct');
	serial.service.advanceTo(823);
	expect(serial.service.metrics()['Database lookups']).toBe(1);
	serial.service.advanceTo(825);
	expect(serial.service.metrics()['Database lookups']).toBe(2);
	serial.service.advanceTo(847);
	expect(serial.pages).toEqual([]);
	const { pages, stays, traffic } = serial.finish();
	expect(stays.map((s) => [s.start, s.end])).toEqual([
		[810, 820],
		[830, 840],
	]);
	expect(pages).toHaveLength(1);
	expect(pages[0]).toMatchObject({
		sent: 800,
		at: 848,
		expected: [3, 2],
		received: [3, 2],
		chain: {
			first: 'direct',
			at: 824,
			full: false,
			ids: [2],
			queries: [
				{ id: stays[0].id, source: 'direct' },
				{ id: stays[1].id, source: 'list' },
			],
		},
	});
	expect(stays[0].id).not.toBe(stays[1].id);
	expect(
		traffic.legs.filter((l) => l.from === 'subscribers' && l.kind === 'read').map((l) => l.reply),
	).toEqual([false, true]);
	expect(watch('direct').finish().pages).toEqual(pages);
});

it('a full local log can be stale, and skipping a source issues neither a cache probe nor a DB lookup', () => {
	const { pages, metrics, stays } = watch('list', {}, 100).finish();
	expect(stays).toHaveLength(1);
	expect(pages[0]).toMatchObject({
		expected: [3, 2],
		received: [3, 1],
		at: 828,
		chain: { first: 'list', at: 824, ids: [3, 1], full: true },
	});
	expect(pages[0].sources.every((s) => s.pulled === undefined)).toBe(true);
	expect(metrics).toMatchObject({
		'Cache misses': 0,
		'Database lookups': 1,
		'Outdated lists': 1,
		'Saved rows examined': 2,
	});
	const direct = watch('direct', { writers: [1] }).finish();
	expect(direct.pages[0]).toMatchObject({
		received: [3, 2],
		box: { ids: [1], examined: 0 },
		chain: { full: true },
	});
	expect(direct.metrics).toMatchObject({ 'Database lookups': 1, 'Saved rows examined': 0 });
});

it('checks TTL at the second lookup and does not invent a database stay for a cache hit', () => {
	const run = (ttl: number) => watch('list', { pageSize: 3, refreshAfter: 100 }, ttl).finish();
	const live = run(120),
		expired = run(55);
	expect(live.pages[1]).toMatchObject({ sent: 900, chain: { at: 924, full: false }, received: [3, 2, 1] });
	expect(live.pages[1].hits.has(1)).toBe(true);
	expect(live.pages[1].chain!.queries.map((q) => q.source)).toEqual(['list']);
	expect(expired.pages[1].hits.size).toBe(0);
	expect(expired.pages[1].chain!.queries.map((q) => q.source)).toEqual(['list', 'direct']);
	expect(live.metrics['Database lookups']).toBe(3);
	expect(expired.metrics['Database lookups']).toBe(4);
});

it('samples the second source at handoff but keeps the original order through intervening writes', () => {
	const arrives = watch('direct', { pageSize: 3, visitsAfter: 10 }).finish();
	// The push commits at 230, between arrival and the 234 handoff.
	expect(arrives.pages[0]).toMatchObject({ expected: [3, 2, 1], received: [3, 2, 1], chain: { at: 234 } });
	const overlap = watch('list', { pageSize: 3, visitsAfter: 10, spacing: 30, writers: [0, 1] }).finish();
	expect(overlap.pages[0]).toMatchObject({ expected: [3, 2, 1], received: [4, 2, 1] });
	expect(overlap.pages[0].sources[1]).toMatchObject({ ids: [2], pulled: [4, 2] });
});

it('does not charge a local hop for a selector with no matching source', () => {
	const load = { program: { key: 'revision', index: 'owner', distribute: [0], fetch: [] } } as const;
	const batch = watch(undefined, load).finish();
	const serial = watch('direct', load).finish();
	expect(serial.pages[0].chain).toMatchObject({ at: 804, ids: [], full: false });
	expect(serial.pages[0].at).toEqual(batch.pages[0].at);
	expect(serial.metrics).toEqual(batch.metrics);
});

it('competing serial reads rejoin the shared queue and moving the deadline only changes grading', () => {
	const run = (deadline: number) => watch('direct', { burst: 3, deadline }).finish();
	const strict = run(60),
		relaxed = run(80);
	expect(strict.stays.map((s) => [s.key, s.start, s.end])).toEqual([
		[0, 810, 820],
		[1, 820, 830],
		[2, 830, 840],
		[0, 840, 850],
		[1, 850, 860],
		[2, 860, 870],
	]);
	expect(strict.pages).toEqual(relaxed.pages);
	expect(strict.stays).toEqual(relaxed.stays);
	expect(strict.metrics['Timely current lists (%)']).toBeCloseTo(100 / 3);
	expect(relaxed.metrics['Timely current lists (%)']).toBe(100);
	const cut = watch('direct', { burst: 3, duration: 860 }).finish();
	expect(cut.pages).toHaveLength(1);
	expect(cut.metrics['Database lookups']).toBe(6);
});
