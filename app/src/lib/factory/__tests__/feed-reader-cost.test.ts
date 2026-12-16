import { expect, it } from 'vitest';
import type { FeedReads } from '../../game/resources/feed-projection';
import { FeedService, type FeedLoad, type FeedPage, type ReaderWork } from '../feed-service';

const half = { prep: 0.5, pack: 0.5 };
type Experiment = Partial<FeedReads> & {
	cost?: FeedLoad['readerCost'];
	cache?: boolean;
	refreshAfter?: number;
	burst?: number;
	pageSize?: number;
	empty?: boolean;
	singleStream?: boolean;
	republish?: boolean;
};

// A monitor combines a saved instrument log with a remote sensor stream.
function observe(options: Experiment, step = 3000, stop = 3000) {
	const { cost, cache, refreshAfter, burst = 1, pageSize = 10, empty, singleStream, republish, ...reads } = options;
	const pages: FeedPage[] = [];
	const work: ReaderWork[] = [];
	const service = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{
			input: 'monitors', app: 'collector', db: 'history',
			cache: cache ? { id: 'samples', ttl: 5000, invalidate: true } : undefined,
		},
		{
			audiences: singleStream ? [256] : [1, 2], writers: republish ? [1, 1] : [singleStream ? 0 : 1],
			burst, pageSize, first: 100, spacing: republish ? 100 : 1800, visitsAfter: republish ? 90 : 0,
			refreshAfter, deadline: 200, duration: 3000,
			order: 'revision', readerCost: cost,
			program: { key: 'revision', index: 'owner', distribute: singleStream ? [] : [0], fetch: empty ? [] : [singleStream ? 0 : 1] },
		},
		1,
		{ list: !singleStream, above: 1, independent: true, ...reads },
		7143,
		page => pages.push(page),
		slot => work.push(slot),
	);
	for (let ms = step; ms < stop; ms += step) service.advanceTo(ms);
	service.advanceTo(stop);
	const sql = service.floor().traffic.stays.filter(s => s.node === 'history' && s.kind === 'read').sort((a, b) => a.start - b.start);
	return { work, pages, sql, metrics: service.metrics() };
}

it('leaves unbudgeted episodes unchanged, including their service times and observations', () => {
	const legacy = observe({ cache: true, refreshAfter: 50 }, 500, 500);
	expect(legacy).toEqual(observe({ cost: { prep: 0, pack: 0 }, cache: true, refreshAfter: 50 }, 1, 500));
	expect(legacy.work).toEqual([]);
	expect(legacy.pages.map(p => p.at)).toEqual([138, 178]);
	for (const bad of [-1, Infinity, NaN]) {
		expect(() => observe({ cost: { prep: bad, pack: 1 } })).toThrow(RangeError);
		expect(() => observe({ cost: { prep: 1, pack: bad } })).toThrow(RangeError);
	}
});

it('reserves two lanes simultaneously around one SQL batch, then lets the next request run during I/O', () => {
	const { work, pages, sql } = observe({ cost: half, burst: 2 }, 500, 500);
	expect(sql.map(s => [s.arrive, s.start, s.end])).toEqual([[108.5, 110, 130], [109, 130, 150]]);
	expect(pages.map(p => p.at)).toEqual([138.5, 158.5]);
	for (const source of ['list', 'direct']) {
		const jobs = work.filter(w => w.source === source);
		expect(jobs.map(w => [w.phase, w.arrive, w.start, w.end])).toEqual([
			['prep', 104, 104, 104.5], ['prep', 104, 104.5, 105],
			['pack', 134, 134, 134.5], ['pack', 154, 154, 154.5],
		]);
		expect(jobs.every(w => w.packet === pages[Number(w.packet.key)].packet && w.sent === 100)).toBe(true);
	}
});

it('reports real queue arrivals at a cutoff and never reserves a future pack ahead of an earlier arrival', () => {
	const load = { cost: half, burst: 2, refreshAfter: 30 };
	expect(observe(load, 104, 104).work).toEqual([]);
	const queue = observe(load, 1, 104.25);
	expect(queue.pages).toEqual([]);
	expect(queue.work.map(w => [w.arrive, w.start, w.end])).toEqual([
		[104, 104, 104.5], [104, 104, 104.5], [104, 104.5, 105], [104, 104.5, 105],
	]);
	// SQL schedules a return for 134 when its last unit starts at 120.
	// New arrivals at 124 can still start immediately.
	const earlier = observe({ ...load, refreshAfter: 20 }, 1, 126);
	expect(earlier.work.filter(w => w.sent === 120).map(w => w.start)).toEqual([124, 124, 124.5, 124.5]);
	// A tie at 134 uses the engine's FIFO delivery order.
	const partial = observe(load, 1, 137);
	const slots = partial.work.filter(w => w.source === 'list' && w.arrive === 134);
	expect(slots.map(w => [w.phase, w.start])).toEqual([['pack', 134], ['prep', 134.5], ['prep', 135]]);
	expect(partial.work.every(w => w.arrive < 137)).toBe(true);
});

it('queues the next stage only after the first pack, skipping a downstream reader on a full tray', () => {
	const direct = observe({ first: 'direct', cost: half });
	expect(direct.pages[0]).toMatchObject({ at: 148.5, chain: { at: 124.5, ids: [3, 2] }, received: [3, 2, 1] });
	expect(direct.work.map(w => [w.source, w.start])).toEqual([
		['direct', 104], ['direct', 124], ['list', 124.5], ['list', 144],
	]);
	const full = observe({ first: 'list', cost: half, cache: true, pageSize: 1 });
	expect(full.pages[0].chain?.full).toBe(true);
	expect(full.work.map(w => w.source)).toEqual(['list', 'list']);
	expect(full.metrics['Cache misses']).toBe(0);
});

it('passes an unmatched selector through immediately even when Redis is installed', () => {
	const { work, pages } = observe({ first: 'direct', cost: half, cache: true, empty: true });
	expect(pages[0]).toMatchObject({ at: 128.5, chain: { at: 104, ids: [] } });
	expect(pages[0].probe).toBeUndefined();
	expect(work.map(w => [w.source, w.start])).toEqual([['list', 104], ['list', 124]]);
	expect(observe({ cost: half, empty: true, list: false }).work).toEqual([]);
});

it('keeps the original order if another publication arrives while the reader is preparing', () => {
	const { pages } = observe({ republish: true, cost: { prep: 12, pack: 1 } });
	expect(pages[0]).toMatchObject({ sent: 190, expected: [3, 2, 1], received: [4, 3, 2, 1] });
	expect(pages[0].sources[1]).toMatchObject({ ids: [3, 2], pulled: [4, 3, 2] });
	expect(pages[1]).toMatchObject({ sent: 290, expected: [4, 3, 2, 1], received: [4, 3, 2, 1] });
});

it('starts each cached branch when its own reader is ready and joins after the later pack', () => {
	const load = { cost: { prep: 0.5, pack: 12 }, cache: true, refreshAfter: 30 };
	const run = observe(load, 500, 500);
	expect(observe(load, 0.5, 500)).toEqual(run);
	expect(run.pages.map(p => p.at)).toEqual([150, 180]);
	const next = run.work.filter(w => w.sent === 130);
	expect(next.map(w => [w.source, w.arrive, w.start, w.end])).toEqual([
		['list', 134, 136, 136.5], ['direct', 134, 146, 146.5],
		['direct', 156.5, 156.5, 168.5], ['list', 164, 164, 176],
	]);
	expect(run.sql.map(s => s.arrive)).toEqual([108.5, 118.5, 140.5]);
	expect(run.pages[1].probe).toEqual({ depart: 146.5, returned: 156.5 });
	expect(run.pages[1].hits).toEqual(new Set([1]));
	expect(run.pages[1].parallel?.last).toBe(run.sql[2].id);
});

it('can saturate a reader on cache hits alone without holding a CPU for Redis', () => {
	const load = { singleStream: true, burst: 200, cache: true, refreshAfter: 900 };
	const warm = (run: ReturnType<typeof observe>) => run.pages.filter(p => p.sent === 1000);
	const free = warm(observe(load));
	expect(free).toHaveLength(200);
	expect(free.every(p => p.at === 1018)).toBe(true);
	const charged = warm(observe({ ...load, cost: half }));
	expect(charged).toHaveLength(200);
	expect(charged.every(p => p.hits.has(0))).toBe(true);
	expect([charged[0].at, charged.at(-1)?.at]).toEqual([1108.5, 1208]);
	expect(charged.filter(p => p.at - p.sent <= 200)).toHaveLength(184);
});
