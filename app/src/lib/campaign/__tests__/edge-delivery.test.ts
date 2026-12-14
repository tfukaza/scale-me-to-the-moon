import { describe, expect, it } from 'vitest';
import type { Board, Machine } from '../../factory/topology';
import { EdgeDelivery, festivalDelivery, festivalScenario, type EdgeScenario } from '../edge-delivery';

const machine = (id: string, kind: Machine['kind'], label: string): Machine => ({ id, kind, label, x: 0, y: 0, level: 1 });
function makeBoard(...links: [string, string][]): Board {
	return {
		nodes: [machine('fiber', 'client', 'Public fiber'), machine('cdn', 'cache', 'Cloudflare'), machine('app', 'app', 'Node.js')],
		links: links.map(([from, to]) => [from, to, from + '>' + to]), authorPrimary: true, replicaShare: 0,
	};
}
const throughCdn = () => makeBoard(['fiber', 'cdn'], ['cdn', 'app']);
const direct = () => makeBoard(['fiber', 'app']);
function play(board: Board, delivery: 'origin' | 'cdn' | 'invalidate' | 'versioned', options: { printedLink?: boolean; twoLocations?: boolean; stepMs?: number; scenario?: EdgeScenario } = {}) {
	const sim = new EdgeDelivery(board, options.scenario ?? festivalScenario(options.twoLocations ?? true),
		{ caching: delivery !== 'origin', publishing: delivery === 'versioned' ? 'versioned' : delivery === 'invalidate' ? 'purge' : 'overwrite', printedLink: options.printedLink ?? false });
	const stepMs = options.stepMs ?? 50;
	while (sim.now < 8000) sim.advanceTo(Math.min(8000, sim.now + stepMs));
	return sim;
}
const told = (sim: EdgeDelivery) => sim.deliveries.map(d => [sim.scenario.regions[d.region].name, d.start, d.source, d.version, d.ms]);

describe('file delivery on the installed floor', () => {
	it('makes every request cross to the origin and back when no CDN is wired', () => {
		const sim = play(direct(), 'origin');
		expect(sim.deliveries).toHaveLength(13);
		expect(new Set(sim.deliveries.map(d => d.source))).toEqual(new Set(['Direct origin']));
		expect(new Set(sim.deliveries.filter(d => d.region === 0).map(d => d.ms))).toEqual(new Set([175]));
		expect(new Set(sim.deliveries.filter(d => d.region === 1).map(d => d.ms))).toEqual(new Set([245]));
		expect(sim.fetches).toEqual([8, 5]);
	});

	it('answers from the nearest location once that location has fetched the file', () => {
		const sim = play(throughCdn(), 'cdn');
		expect(told(sim).slice(0, 6)).toEqual([
			['Near', 0, 'Edge miss → origin', 1, 214],
			['Far', 300, 'Edge miss → origin', 1, 284],
			['Near', 1000, 'Edge hit', 1, 53],
			['Far', 1300, 'Edge hit', 1, 53],
			['Near', 2000, 'Edge miss → origin', 1, 214],
			['Near', 3000, 'Edge hit', 1, 53],
		]);
		// Each location fetches each file once: the near one holds the poster and the map, the far one the poster.
		expect(sim.fetches).toEqual([2, 1]);
		expect([...sim.copies[0].keys()]).toEqual(['Poster', 'Map']);
		expect([...sim.copies[1].keys()]).toEqual(['Poster']);
	});

	it('keeps serving the old poster from its copies after the correction', () => {
		const sim = play(throughCdn(), 'cdn');
		const afterCorrection = sim.deliveries.filter(d => d.url === 'Poster' && d.start >= 4000);
		expect(afterCorrection.length).toBe(5);
		expect(afterCorrection.every(d => d.wanted === 2 && d.version === 1 && d.source === 'Edge hit')).toBe(true);
	});

	it('purges the near location at once and the far one a second later', () => {
		const sim = play(throughCdn(), 'invalidate');
		const poster = (region: number) => sim.deliveries.filter(d => d.region === region && d.url === 'Poster' && d.start >= 4000)
			.map(d => [d.start, d.version, d.source]);
		expect(poster(0)).toEqual([[4000, 2, 'Edge miss → origin'], [6000, 2, 'Edge hit']]);
		expect(poster(1)).toEqual([[4300, 1, 'Edge hit'], [5300, 2, 'Edge miss → origin'], [6300, 2, 'Edge hit']]);
	});

	it('serves a versioned URL as the version it names, so a printed link stays on the old poster', () => {
		const app = play(throughCdn(), 'versioned');
		expect(app.deliveries.every(d => d.version === d.wanted)).toBe(true);
		expect(app.deliveries.filter(d => d.start >= 4000 && d.url.startsWith('Poster')).every(d => d.url === 'Poster-v2')).toBe(true);
		const printed = play(throughCdn(), 'versioned', { printedLink: true });
		const late = printed.deliveries.filter(d => d.start >= 4000 && d.url.startsWith('Poster'));
		expect(late.every(d => d.url === 'Poster-v1' && d.version === 1 && d.wanted === 2)).toBe(true);
	});

	it('preserves an old link on a cold miss even when purging would be instantaneous', () => {
		const scenario = festivalScenario(true, 'gallery');
		const immediate = { ...scenario, regions: scenario.regions.map(region => ({ ...region, purgeDelayMs: 0 })) };
		const saved = (sim: EdgeDelivery) => sim.deliveries.find(d => d.start === 4300);
		expect(saved(play(throughCdn(), 'invalidate', { scenario: immediate }))).toMatchObject({
			source: 'Edge miss → origin', wanted: 1, version: 2,
		});
		const sim = play(throughCdn(), 'versioned', { scenario: immediate });
		expect(saved(sim)).toMatchObject({ source: 'Edge miss → origin', wanted: 1, version: 1 });
		expect(sim.copies[1].get('Poster-v2')).toBe(2);
		expect(sim.copies[1].get('Poster-v1')).toBe(1);
		expect(sim.planned.map(p => p.at)).toEqual([4, 4.3, 6, 6.3]);
		expect(play(direct(), 'versioned', { scenario }).deliveries.every(d => d.version === d.wanted)).toBe(true);
	});

	it('passes every request through a CDN that is set to keep no copies', () => {
		const sim = play(throughCdn(), 'origin');
		expect(new Set(sim.deliveries.map(d => d.source))).toEqual(new Set(['Direct origin']));
		expect(new Set(sim.deliveries.filter(d => d.region === 0).map(d => d.ms))).toEqual(new Set([214]));
		expect(sim.copies.every(copies => copies.size === 0)).toBe(true);
		expect(sim.fetches).toEqual([8, 5]);
		expect(sim.floor().cache?.('cdn')).toBeUndefined();
	});

	it('follows the cables that are installed', () => {
		// Cloudflare is on the floor but nothing is wired to it: viewers reach Node.js directly.
		expect(new Set(play(direct(), 'cdn').deliveries.map(d => d.source))).toEqual(new Set(['Direct origin']));
		// Both routes are wired: viewers go through Cloudflare.
		expect(play(makeBoard(['fiber', 'cdn'], ['cdn', 'app'], ['fiber', 'app']), 'cdn').fetches).toEqual([2, 1]);
		// Cloudflare has no origin behind it and there is no direct cable: nothing is delivered.
		const cut = play(makeBoard(['fiber', 'cdn']), 'cdn');
		expect(cut.deliveries.every(d => d.version === undefined && d.ms === undefined)).toBe(true);
		expect(cut.offered).toBe(13);
	});

	it('records each request as a packet crossing the installed cables for as long as the distance takes', () => {
		const scenario: EdgeScenario = { ...festivalScenario(true), requests: [{ at: 0, file: 0, region: 1 }] };
		const sim = new EdgeDelivery(throughCdn(), scenario, { caching: true, publishing: 'overwrite', printedLink: false });
		sim.advanceTo(400);
		const legs = sim.traffic.legs.map(leg => [leg.cable, leg.reply, Math.round(leg.t1 - leg.t0)]);
		expect(legs).toEqual([
			['fiber>cdn', false, 25], ['cdn>app', false, 110], ['cdn>app', true, 110], ['fiber>cdn', true, 25],
		]);
		expect(sim.traffic.stays.map(stay => stay.node)).toEqual(['cdn', 'app']);
		expect(sim.floor().cache?.('cdn')).toEqual({ hits: 0, misses: 1 });
		expect(sim.floor().cache?.('app')).toBeUndefined();
	});

	it('gives the same deliveries whatever the step size', () => {
		for (const delivery of ['origin', 'cdn', 'invalidate', 'versioned'] as const) {
			const whole = told(play(throughCdn(), delivery, { stepMs: 1000 }));
			for (const stepMs of [1, 7, 50]) expect(told(play(throughCdn(), delivery, { stepMs })), delivery + ' at ' + stepMs + ' ms').toEqual(whole);
		}
	});

	it('queues requests that arrive together at the origin', () => {
		const scenario: EdgeScenario = { ...festivalScenario(false), requests: [0, 0, 0].map(() => ({ at: 0, file: 0, region: 0 })) };
		const sim = new EdgeDelivery(direct(), scenario, { caching: false, publishing: 'overwrite', printedLink: false });
		sim.advanceTo(90);
		expect(sim.floor().queue(sim.board.nodes[2])).toBeGreaterThan(0);
		sim.advanceTo(1000);
		const times = sim.deliveries.map(d => d.ms!);
		expect(times[0]).toBe(175);
		expect(times[1]).toBeGreaterThan(times[0]);
		expect(times[2]).toBeGreaterThan(times[1]);
	});
});

describe('festival poster component', () => {
	it('grades the same promises as before on the floor it is given', () => {
		const run = (settings: Record<string, string>) => {
			const component = festivalDelivery(settings);
			for (let time = 50; time <= 8000; time += 50) component.advanceTo(time);
			return component.metrics();
		};
		expect(run({ assets: 'Origin', regions: 'Two locations' })).toMatchObject({
			'Fast replies within 100 ms': 0, 'Origin fetches': 13, 'Most origin fetches per location': 8,
			'Viewer requests offered': 13, 'Viewer replies delivered': 13, 'Stale viewer replies': 0 });
		expect(run({ assets: 'CDN', regions: 'Two locations' })).toMatchObject({
			'Fast replies within 100 ms': 10, 'Origin fetches': 3, 'Most origin fetches per location': 2, 'Stale viewer replies': 5 });
		expect(run({ assets: 'CDN', publish: 'Publish versioned files', regions: 'Two locations' })).toMatchObject({
			'Incorrect replies outside correction window': 0, 'Stale viewer replies': 0, 'Fresh asset delivery (%)': 100 });
		expect(run({ assets: 'CDN', publish: 'Overwrite and purge', regions: 'Two locations' })).toMatchObject({
			'Incorrect replies outside correction window': 1, 'Stale viewer replies': 1 });
	});
});
