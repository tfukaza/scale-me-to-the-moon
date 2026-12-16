import { expect, it } from 'vitest';
import type { FeedSource } from '../../game/resources/feed-projection';
import { FeedService, type FeedPage } from '../feed-service';

// A monitor combines a local sensor log with a shared remote stream.
interface Probe {
	first?: FeedSource;
	independent?: boolean;
	burst?: number;
	refreshAfter?: number;
	ttl?: number;
	replacement?: number;
	visitsAfter?: number;
	invalidate?: boolean;
}

function monitor(plan: Probe, step = 500, stop = 500) {
	const { first, independent, burst = 1, refreshAfter, ttl = 1000, replacement, invalidate = false } = plan;
	const pages: FeedPage[] = [];
	const service = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{
			input: 'monitor',
			app: 'reader',
			db: 'history',
			queue: 'samples',
			worker: 'logger',
			cache: { id: 'cache', ttl, invalidate },
		},
		{
			audiences: [1, 2],
			writers: replacement === undefined ? [1] : [1, replacement],
			burst,
			first: 100,
			spacing: 100,
			duration: 500,
			// Put the next sample at 200, after the probe but before its fill.
			visitsAfter: plan.visitsAfter ?? (replacement === undefined ? 0 : first === 'list' ? 70 : 80),
			refreshAfter,
			deadline: 200,
			pageSize: 10,
			order: 'revision',
			program: { key: 'revision', index: 'owner', distribute: [0], fetch: [1] },
		},
		1,
		{ list: true, above: 1, first, independent },
		7143,
		(page) => pages.push(page),
	);
	for (let at = step; at < stop; at += step) service.advanceTo(at);
	service.advanceTo(stop);
	const { stays, legs } = service.floor().traffic;
	const visits = (kind: 'read' | 'edit') =>
		stays.filter((s) => s.node === 'cache' && s.kind === kind).map((s) => s.arrive);
	const sql = stays.filter((s) => s.node === 'history' && s.kind === 'read').sort((a, b) => a.start - b.start);
	const replies = legs.filter((l) => l.from === 'monitor' && l.kind === 'read' && l.reply);
	const pending = [...service.pendingParallel()];
	return { pages, stays, sql, replies, pending, probes: visits('read'), fills: visits('edit'), metrics: service.metrics() };
}

it('keeps the original identities for queued and returning branches only until the monitor receives its page', () => {
	const plan = { independent: true, burst: 2 };
	const partial = monitor(plan, 1, 125);
	expect(partial).toEqual(monitor(plan, 125, 125));
	expect(partial.pages).toEqual([]);
	expect(partial.pending).toHaveLength(2);
	for (const [i, visit] of partial.pending.entries()) {
		expect(visit.packet.key).toBe(i);
		expect(visit.queries.map((q) => q.source)).toEqual(['list', 'direct']);
		const [local, remote] = visit.queries.map((q) => partial.sql.find((s) => s.id === q.id)!);
		expect(local.start).toBe(110 + i * 10);
		expect(remote).toMatchObject({ arrive: 118, start: Infinity, end: Infinity });
	}
	expect(monitor(plan, 1, 149).pending.map((p) => p.packet.key)).toEqual([1]);
	expect(monitor(plan).pending).toEqual([]);
	const hot = monitor({ independent: true, refreshAfter: 50 }, 1, 165);
	expect(hot.pending[0].queries.map((q) => q.source)).toEqual(['list']);
});

it('reads the local log during a remote probe and replies once when both results are back', () => {
	const plan = { independent: true, refreshAfter: 50 };
	const run = monitor(plan);
	expect(monitor(plan, 1)).toEqual(run);
	const { pages, sql } = run;
	expect(run.probes).toEqual([108, 158]);
	expect(run.fills).toEqual([138]);
	expect(sql.map((s) => [s.arrive, s.start, s.end])).toEqual([
		[108, 110, 120],
		[118, 120, 130],
		[158, 160, 170],
	]);
	expect(pages.map((p) => p.probe)).toEqual([{ depart: 104, returned: 114 }, { depart: 154, returned: 164 }]);
	expect(pages[0].parallel).toEqual({
		queries: [{ id: sql[0].id, source: 'list' }, { id: sql[1].id, source: 'direct' }],
		last: sql[1].id,
	});
	expect(pages[1].parallel).toEqual({ queries: [{ id: sql[2].id, source: 'list' }], last: sql[2].id });
	expect(pages.map((p) => p.at)).toEqual([138, 178]);
	expect(run.replies.map((l) => [l.id, l.t0, l.t1])).toEqual([
		[pages[0].packet.id, 134, 138],
		[pages[1].packet.id, 174, 178],
	]);
	expect(run.metrics).toMatchObject({ 'Cache hits': 1, 'Cache misses': 1, 'Database lookups': 3 });
	const batch = monitor({ refreshAfter: 50 });
	expect(batch.pages.map((p) => p.at)).toEqual([148, 188]);
	expect(pages.map((p) => p.received)).toEqual(batch.pages.map((p) => p.received));
});

it('shares one SQL lane between independent arrivals and links each result to its own two queries', () => {
	const { sql, pages, replies } = monitor({ independent: true, burst: 2 });
	expect(sql.map((s) => [s.key, s.start, s.end])).toEqual([
		[0, 110, 120], [1, 120, 130], [0, 130, 140], [1, 140, 150],
	]);
	expect(new Set(sql.map((s) => s.id)).size).toBe(4);
	expect(replies).toHaveLength(2);
	expect(pages.map((p) => [p.packet.key, p.at, p.received])).toEqual([[0, 148, [3, 2, 1]], [1, 158, [3, 2]]]);
	for (const [i, page] of pages.entries()) {
		expect(page.parallel?.queries.map((q) => q.id)).toEqual([sql[i].id, sql[i + 2].id]);
		expect(page.parallel?.last).toBe(sql[i + 2].id);
	}
});

const cases = [
	{ mode: 'batched', first: undefined, fill: 148, probe: 108 },
	{ mode: 'direct first', first: 'direct', fill: 138, probe: 108 },
	{ mode: 'list first', first: 'list', fill: 158, probe: 128 },
] as const;

it.each(cases)('$mode uses expiry at probe arrival', ({ first, fill, probe }) => {
	const plan = { first, refreshAfter: first ? 40 : 50 };
	const boundary = monitor({ ...plan, ttl: 10 });
	const live = monitor({ ...plan, ttl: 11 });
	expect(boundary.probes).toEqual([probe, fill + 10]);
	expect(boundary.fills[0]).toBe(fill);
	expect(boundary.pages[1].hits.size).toBe(0);
	expect(boundary.metrics).toMatchObject({ 'Cache misses': 2, 'Database lookups': 4 });
	expect(live.pages[1].hits).toEqual(new Set([1]));
	expect(live.metrics).toMatchObject({ 'Cache hits': 1, 'Database lookups': 3 });
	if (first === 'list') {
		expect(boundary.pages[1].chain?.at).toBe(164);
		expect(boundary.pages[1].chain?.queries.map((q) => q.source)).toEqual(['list', 'direct']);
		expect(live.pages[1].chain?.queries.map((q) => q.source)).toEqual(['list']);
	}
});

// A list-first refresh must clear the same SQL lane as the original miss,
// so its probe cannot coincide exactly with that miss's fill.
it.each(cases.filter((c) => c.first !== 'list'))('$mode sees a fill at its arrival, never before it', ({ first, fill }) => {
	const refreshAfter = fill - 108;
	const earlier = monitor({ first, refreshAfter: refreshAfter - 10 });
	const simultaneous = monitor({ first, refreshAfter });
	expect(earlier.probes[1]).toBe(fill - 10);
	expect(earlier.pages[1].hits.size).toBe(0);
	expect(simultaneous.probes).toEqual([108, fill]);
	expect(simultaneous.fills).toEqual([fill]);
	expect(simultaneous.pages[1].hits).toEqual(new Set([1]));
	expect(simultaneous.metrics).toMatchObject({ 'Database lookups': 3, 'Cache hits': 1 });
});

it.each(cases)('$mode keeps an older miss from undoing invalidation', ({ first }) => {
	const ttlOnly = monitor({ first, replacement: 1 });
	const purge = monitor({ first, replacement: 1, invalidate: true });
	const unrelated = monitor({ first, replacement: 0, invalidate: true });
	expect(ttlOnly.probes[0]).toBeLessThan(200);
	expect(ttlOnly.fills[0]).toBeGreaterThan(200);
	expect(ttlOnly.pages[1]).toMatchObject({ expected: [4, 3, 2, 1], received: [3, 2, 1], hits: new Set([1]) });
	expect(ttlOnly.metrics['Timely current lists (%)']).toBe(50);
	expect(purge.pages[0]).toMatchObject({ expected: [3, 2, 1], received: [3, 2, 1] });
	expect(purge.pages[1]).toMatchObject({ expected: [4, 3, 2, 1], received: [4, 3, 2, 1], hits: new Set() });
	expect(purge.metrics).toMatchObject({ 'Database lookups': 4, 'Timely current lists (%)': 100 });
	expect(unrelated.pages[1]).toMatchObject({ received: [4, 3, 2, 1], hits: new Set([1]) });
	expect(unrelated.metrics).toMatchObject({ 'Database lookups': 3, 'Timely current lists (%)': 100 });
});

it('cancels an invalidated fill before it leaves the app even when publication coincides with SQL completion', () => {
	const plan = { replacement: 1, visitsAfter: 60 };
	const ttl = monitor(plan);
	const purge = monitor({ ...plan, invalidate: true });
	expect(ttl.fills).toEqual([208]);
	expect(purge.sql[0].end).toBe(200);
	expect(purge.fills).toEqual([308]);
});

it('keeps cache choices, service intervals and receipts independent of seek granularity', () => {
	for (const { first } of cases) {
		for (const plan of [{ first, refreshAfter: 40, ttl: 10 }, { first, replacement: 1, invalidate: true }]) {
			expect(monitor(plan, 1)).toEqual(monitor(plan));
		}
	}
});
