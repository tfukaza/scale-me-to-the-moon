import { describe, expect, it } from 'vitest';
import { LinkExchange, openingCatalog, preset, type StorageFamily } from '../link-exchange';
import { LinkIndex, type LinkRecord } from '../link-index';

function finish(sim: LinkExchange) {
	while (!sim.done) sim.tick();
	return sim.snapshot();
}
const families: StorageFamily[] = ['Key-value', 'Indexed SQL'];
describe('The Link Exchange', () => {
	it.each(families)('serves launch day by short code with %s', family => {
		const sim = new LinkExchange(0, preset(family));
		expect(sim.next()).toBeNull();
		const end = finish(sim);
		expect(end.passed).toBe(true);
		expect(end.last.Redirect?.rows).toBe(1);
		expect(end.last.Redirect?.partitions).toHaveLength(1);
		expect(sim.next()?.initial.length).toBeGreaterThan(openingCatalog().length);
	});
	it('makes the lookup depend on fields supplied by the caller', () => {
		const sim = new LinkExchange(1);
		const end = finish(sim);
		expect(end.redirects).toBe(100);
		expect(end.pages).toBe(0);
		expect(end.last['Creator page']?.rows).toBeGreaterThanOrEqual(800);
		const byCreator = sim.replay({ ...sim.layout, group: 'Creator' });
		const flipped = finish(byCreator);
		expect(flipped.last.Redirect?.partitions).toHaveLength(4);
		expect(flipped.last['Creator page']?.rows).toBe(10);
		expect(sim.next()).toBeNull();
	});
	it.each(families)('supports both a cheaper split design and expanded capacity with %s', family => {
		const layout = { ...preset(family), secondary: true };
		const sim = new LinkExchange(2, layout);
		for (let i = 0; i < 8; i++) sim.tick();
		const midway = sim.snapshot();
		expect(Math.max(...midway.queues)).toBeGreaterThan(20);
		expect(Math.min(...midway.queues)).toBe(0);
		expect(midway.stalePages > 0).toBe(family === 'Key-value');
		expect(finish(sim).passed).toBe(false);
		const split = finish(sim.replay({ ...layout, buckets: 4 }));
		const expanded = finish(sim.replay({ ...layout, capacity: 'Expanded' }));
		expect(split.passed && expanded.passed).toBe(true);
		expect(split.cost).toBeLessThan(expanded.cost);
		expect(split.last['Creator page']?.partitions).toHaveLength(4);
		expect(expanded.last['Creator page']?.partitions).toHaveLength(1);
	});
	it('replays the exact prior records and traffic', () => {
		const sim = new LinkExchange(1, { ...preset('Key-value'), secondary: true });
		const first = finish(sim);
		expect(first.passed).toBe(true);
		expect(sim.replay().initial).toBe(sim.initial);
		expect(finish(sim.replay())).toEqual(first);
	});
});

describe('creator lookup', () => {
	it('merges the ten newest in order across buckets and breaks ties by short code', () => {
		const records: LinkRecord[] = openingCatalog().slice(0, 27).map((r, i) =>
			({ ...r, creator: 'Test', created: Math.floor(i / 3) }));
		const expected = [...records].sort((a, b) => b.created - a.created || a.code.localeCompare(b.code)).slice(0, 10);
		for (const buckets of [1, 4] as const) for (const order of ['Short code', 'Creation time'] as const) {
			const index = new LinkIndex('Creator', { ...preset('Indexed SQL'), buckets, order });
			for (const row of records) index.add(row);
			const result = index.read('Creator page', 'Test');
			expect(result.found).toEqual(expected);
			expect(result.nodes).toHaveLength(buckets);
			if (buckets === 1) expect(result.rows).toBe(order === 'Short code' ? records.length : 10);
			expect(index.read('Creator page', 'Missing').found).toEqual([]);
		}
	});
});

describe('storage engine migration parity', () => {
	it('preserves seeded traffic, freshness, queue pressure and cost', () => {
		const observations = [];
		for (const family of families) for (const wave of [0, 1, 2]) {
			const variants = wave === 2 ? [{}, { buckets: 4 as const }, { capacity: 'Expanded' as const }] : [{}];
			for (const variant of variants) {
				const sim = new LinkExchange(wave, { ...preset(family), secondary: wave > 0, ...variant });
				for (let i = 0; i < 8; i++) sim.tick();
				const queues = sim.snapshot().queues;
				const { redirects, pages, writes, stalePages, slowPage, cost, passed } = finish(sim);
				observations.push([family, wave, cost, queues.join('/'), redirects, pages, writes, stalePages, slowPage?.latency, passed].join(' '));
			}
		}
		expect(observations).toMatchInlineSnapshot(`
			[
			  "Key-value 0 12 0/0/0/0 100  100 0  true",
			  "Key-value 1 15 0/1/0/0 100 100 100 0 30 true",
			  "Key-value 2 15 0/0/0/56 94.375 7.5 76.875 73 1880 false",
			  "Key-value 2 15 1/1/1/1 100 100 100 0 30 true",
			  "Key-value 2 23 0/0/0/0 100 100 100 0 10 true",
			  "Indexed SQL 0 12 0/0/0/0 100  100 0  true",
			  "Indexed SQL 1 15 0/1/0/0 100 100 100 0 30 true",
			  "Indexed SQL 2 15 0/0/0/56 77.5 15 11.375 0 1880 false",
			  "Indexed SQL 2 15 1/1/1/1 100 100 100 0 30 true",
			  "Indexed SQL 2 23 0/0/0/0 100 100 100 0 10 true",
			]
		`);
	});
});

it('exercises an acknowledged short code before the secondary index catches up', () => {
	for (const family of ['Key-value', 'Indexed SQL'] as const) {
		const run = new LinkExchange(2, { ...preset(family), group: 'Creator', secondary: true, buckets: 4 }, undefined, true);
		const result = finish(run);
		expect(result.sameWaveRedirects).toBeGreaterThan(0);
		expect(result.immediateRedirect).toBe(Number(family === 'Indexed SQL'));
		expect(result.pages).toBeGreaterThanOrEqual(95);
	}
});

describe('the wave clock', () => {
	it('runs in plain milliseconds: a reply leaves at the end of the ten-millisecond round that finished its work', () => {
		const sim = new LinkExchange(0, preset('Key-value'));
		sim.tick();
		const redirect = sim.snapshot().last.Redirect!;
		// One lookup of two work units fits in the round it arrives in.
		expect(redirect.latency).toBe(10);
		expect(sim.time).toBe(1);
		expect(sim.traffic.now).toBe(1000);
	});

	it('ends after eighteen seconds and reports each closed second to the monitor', () => {
		const sim = new LinkExchange(1, preset('Key-value'));
		for (let n = 0; n < 40; n++) sim.tick();
		expect(sim.done).toBe(true);
		expect(sim.time).toBe(18);
		// Creator pages scan every partition without a creator lookup, so the monitor has heard of misses.
		expect(sim.snapshot().monitor.history.length).toBeGreaterThan(0);
	});

	it('sends only what it is handed in a practice run', () => {
		const sim = new LinkExchange(2, preset('Key-value'));
		expect(sim.testTraffic('Link visitor', 5)[0]).toBe('5/5 replies · 5 correct within 200 ms');
		expect(sim.testTraffic('Link creator', 1)[0]).toBe('1/1 replies · 1 correct within 200 ms');
		// The live wave is untouched by practice.
		expect(sim.time).toBe(0);
		expect(sim.snapshot().monitor.history).toHaveLength(0);
	});
});
