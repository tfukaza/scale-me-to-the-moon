import { describe, expect, it } from 'vitest';
import { cases, designFor } from '../cases/catalog';
import { ScenarioCircuit, type Recipe, type Installation } from '../cases/recipe';
import { IncidentTrial } from '../cases/trial';
const brief = cases.find((b) => b.id === 'photo-wire')!;
const journey = (c: ScenarioCircuit, id: number) => c.traffic.legs.filter(leg => leg.id === id)
	.sort((a, b) => a.t0 - b.t0).map(leg => (leg.reply ? '<' : '>') + leg.cable);
const sent = (c: ScenarioCircuit, cable: string) => [...new Set(c.traffic.legs.filter(leg => leg.cable === cable && !leg.reply).map(leg => leg.id))];

describe('scenario recipes', () => {
	it('plays an unregistered case using only its wiring, forecast and promises', () => {
		const recipe: Recipe = {
			traffic: { base: 10, peak: 10, surge: [0, 3] },
			forecast: { duration: 3, onset: [1, 1] },
			events: {},
			parts: [
				{ id: 'second', kind: 'service', inputs: { requests: 'first.served', capacity: 3 } },
				{ id: 'first', kind: 'service', inputs: { requests: 'traffic', capacity: 8 } },
			],
			promises: [
				{
					label: 'Late-stage throughput',
					served: 'second.served',
					offered: 'first.served',
					goal: 37,
				},
			],
		};
		const t = new IncidentTrial({ ...brief, id: 'new-id', recipe, dials: [] }, {}, 1);
		t.finish();
		expect(t.time).toBe(3);
		// The first machine takes ten a second until its queue is a quarter second long, then eight. The second serves three.
		expect(t.result.offered).toEqual([26]);
		expect(t.result.achieved).toEqual([11]);
		expect(t.result.passed).toBe(true);
		expect(t.series(t.channels[0].id)).toEqual([50, 37.5, 37.5]);
	});
	it('keeps upstream losses in the customer denominator and admits staff uploads on their own path', () => {
		const t = new IncidentTrial(brief, {}, 7143);
		t.finish();
		const cut = t.frames[t.start + 1],
			overlap = t.frames[t.start + 10];
		expect(cut.measures[0].offered).toBeGreaterThan(0);
		expect(cut.measures[0].achieved).toBe(0);
		expect(cut.measures[1].achieved).toBe(cut.measures[1].offered);
		expect(overlap.measures[1].offered).toBeGreaterThan(0);
		expect(overlap.measures[1].achieved).toBe(0);
		expect(overlap.phase).toContain('Backbone isolated');
		expect(overlap.phase).toContain('Index restarting');
		expect(overlap.stages['region.index'].up).toBe(false);
	});
	it('keeps state per installation: two machines on one stream each have a queue of their own', () => {
		const machine = (id: string, capacity: number): Installation => ({ kind: 'service', id, inputs: { requests: 'traffic', capacity } });
		const recipe: Recipe = {
			traffic: { base: 9, peak: 9, surge: [0, 0] },
			forecast: { duration: 2, onset: [1, 1] },
			events: {},
			parts: [machine('fast', 20), machine('slow', 4)],
			promises: [
				{ label: 'Fast', served: 'fast.served', offered: 'traffic', goal: 90 },
				{ label: 'Slow', served: 'slow.served', offered: 'traffic', goal: 90 },
			],
		};
		const sim = new ScenarioCircuit(recipe, {}, 1, () => 9);
		sim.advanceTo(2000);
		expect(sim.frames.map(frame => frame.measures.map(m => m.achieved + '/' + m.offered))).toEqual([['9/9', '5/9'], ['9/9', '4/9']]);
	});
	it('reports broken wires, repeated IDs, unknown controls, measurement typos and cycles at installation', () => {
		const node: Installation = {
			id: 'sample',
			kind: 'service',
			inputs: { requests: 'traffic', capacity: 1 },
		};
		function compile(parts: Installation[], served = 'sample.served') {
			return new ScenarioCircuit(
				{
					...brief.recipe,
					parts,
					gauges: [],
					promises: [{ label: 'Output', goal: 99, served, offered: 'traffic' }],
				},
				{},
				1,
			);
		}
		expect(() => compile([node, node])).toThrow(/duplicate installation/);
		expect(() =>
			compile([{ ...node, inputs: { ...node.inputs, capacity: 'absent.rate' } }]),
		).toThrow(/Unknown wire/);
		expect(() => compile([{ ...node, inputs: { ...node.inputs, capacity: '$missing' } }])).toThrow(
			/design control/,
		);
		expect(() =>
			compile([{ ...node, inputs: { ...node.inputs, requests: 'sample.served' } }]),
		).toThrow(/cycle/);
		expect(() => compile([node], 'sample.typo')).toThrow(/measurement/);
		// Requests reach a part only from the public or from the output another part passes them on.
		expect(() => compile([{ ...node, inputs: { ...node.inputs, requests: 4 } }])).toThrow(/not a stream of requests/);
		const staging: Installation = { id: 'staging', kind: 'stagedWrite', inputs: { arrivals: 'traffic', buffer: 4 } };
		expect(() => compile([staging, { ...node, inputs: { ...node.inputs, requests: 'staging.pending' } }]))
			.toThrow(/not a stream of requests/);
		// Work is taken only from a part that holds some.
		const cell = (gets: string): Installation => ({ id: 'cell', kind: 'storageCell',
			inputs: { capacity: 8, preferredFirst: 0, primaryReads: 1, gets, puts: 'staging' } });
		expect(() => compile([node, staging, cell('sample')])).toThrow(/holds no work/);
		expect(() => compile([node, staging, cell('absent')])).toThrow(/holds no work/);
	});
	it('scores every existing lab case after changing its identifier', () => {
		for (const b of cases) {
			const d = designFor(b),
				a = new IncidentTrial(b, d, 0),
				renamed = new IncidentTrial({ ...b, id: 'renamed' }, d, 0);
			a.finish();
			renamed.finish();
			expect(renamed.frames).toEqual(a.frames);
			expect(renamed.result).toEqual(a.result);
		}
	});
});

describe('requests through a circuit', () => {
	/** Ten requests in every second, whatever the seed. */
	const circuit = (parts: Installation[]) => new ScenarioCircuit({
		traffic: { base: 10, peak: 10, surge: [0, 1] }, forecast: { duration: 2, onset: [1, 1] }, events: {}, parts,
		promises: [{ label: 'Served', goal: 1, served: parts[0].id + '.' + (parts[0].kind === 'stagedWrite' ? 'placed' : 'served'), offered: 'traffic' }],
	}, {}, 1, () => 10);

	it('carries one request from part to part and its reply back the way it came', () => {
		const c = circuit([
			{ id: 'second', kind: 'service', inputs: { requests: 'first.served', capacity: 30 } },
			{ id: 'first', kind: 'service', inputs: { requests: 'traffic', capacity: 80 } },
		]);
		c.advanceTo(1000);
		const ids = sent(c, 'traffic>first');
		expect(ids).toHaveLength(10);
		expect(sent(c, 'first>second')).toEqual(ids);
		expect(journey(c, ids[0])).toEqual(['>traffic>first', '>first>second', '<first>second', '<traffic>first']);
		// It sets out at the start of the second, crosses in 4 ms and is served for 12.5 ms and then 33.3 ms.
		const [out, on, back, home] = c.traffic.legs.filter(leg => leg.id === ids[0]).sort((a, b) => a.t0 - b.t0);
		expect([out.t0, out.t1, on.t0, on.t1]).toEqual([0, 4, 16.5, 20.5]);
		expect(back.t0).toBeCloseTo(20.5 + 1000 / 30);
		expect(home.t1).toBeCloseTo(28.5 + 1000 / 30);
		expect(c.traffic.stays.filter(stay => stay.id === ids[0]).map(stay => stay.node)).toEqual(['first', 'second']);
	});

	it('gives a second part on the same output requests of its own, which start at that output', () => {
		const c = circuit([
			{ id: 'first', kind: 'service', inputs: { requests: 'traffic', capacity: 80 } },
			{ id: 'one', kind: 'service', inputs: { requests: 'first.served', capacity: 90 } },
			{ id: 'two', kind: 'service', inputs: { requests: 'first.served', capacity: 90 } },
		]);
		c.advanceTo(1000);
		const first = sent(c, 'traffic>first'), one = sent(c, 'first>one'), two = sent(c, 'first>two');
		expect(one).toEqual(first);
		expect(two).toHaveLength(10);
		for (const id of two) expect(first).not.toContain(id);
		expect(journey(c, two[0])).toEqual(['>first>two', '<first>two']);
	});

	it('lets a part that watches a stream start requests of its own, where it stands', () => {
		const c = circuit([
			{ id: 'writes', kind: 'stagedWrite', inputs: { arrivals: 'uploads.arrivals', buffer: 8 } },
			{ id: 'uploads', kind: 'sampleEvery', inputs: { requests: 'traffic', per: 5 } },
			{ id: 'region', kind: 'storageRegion', inputs: { age: -1, writeRate: 12, gets: 'reads', puts: 'writes' } },
			{ id: 'reads', kind: 'cachedRead', inputs: { requests: 'traffic', size: 0, hotShare: 0, hotKeys: 1, coldKeys: 64 } },
		]);
		c.advanceTo(1000);
		expect(c.starts('uploads')).toBe(true);
		expect(c.starts('reads')).toBe(false);
		const uploads = sent(c, 'uploads>writes'), downloads = sent(c, 'traffic>reads');
		expect([uploads.length, downloads.length]).toEqual([2, 10]);
		for (const id of uploads) expect(downloads).not.toContain(id);
		// An upload waits in staging for placement, crosses to it, comes back placed and is answered.
		expect(journey(c, uploads[0])).toEqual(['>uploads>writes', '>writes>region', '<writes>region', '<uploads>writes']);
		// A download the cache misses is looked up by the region's index.
		expect(journey(c, downloads[0])).toEqual(['>traffic>reads', '>reads>region', '<reads>region', '<traffic>reads']);
		expect(c.frames[0].measures[0]).toEqual({ achieved: 2, offered: 10 });
	});

	it('shows a request that waits in a part as that part\'s queue until another part takes it', () => {
		const c = circuit([
			{ id: 'writes', kind: 'stagedWrite', inputs: { arrivals: 'traffic', buffer: 40 } },
			{ id: 'reads', kind: 'cachedRead', inputs: { requests: 'traffic', size: 0, hotShare: 0, hotKeys: 1, coldKeys: 64 } },
			{ id: 'cell', kind: 'storageCell', inputs: { capacity: 4, preferredFirst: 1, primaryReads: 0, gets: 'reads', puts: 'writes' } },
		]);
		c.advanceTo(1000);
		// Ten uploads a second reach a cell that places four.
		expect(c.frames[0].measures[0]).toEqual({ achieved: 3, offered: 10 });
		expect(c.queued('writes')).toBe(6);
		const waiting = c.traffic.stays.filter(stay => stay.node === 'writes' && stay.end === Infinity);
		expect(waiting).toHaveLength(6);
		for (const stay of waiting) expect(c.traffic.isQueued(stay.id)).toBe(true);
		// The cell takes uploads first, so no download is looked up in time: each waits its quarter second and fails.
		const lost = c.traffic.stays.filter(stay => stay.node === 'reads' && stay.lost);
		expect(lost.length).toBeGreaterThan(5);
		for (const stay of lost) expect(stay.start - stay.arrive).toBeCloseTo(250);
	});

	it('follows every lab case to its close with nothing left on the floor but what waits in a queue', () => {
		for (const b of cases) {
			const trial = new IncidentTrial(b, designFor(b), 7143);
			expect(() => trial.finish()).not.toThrow();
			for (const offered of trial.result.offered) expect(offered).toBeGreaterThan(0);
			const waiting = trial.traffic.stays.filter(stay => stay.end === Infinity);
			for (const stay of waiting) expect(trial.traffic.isQueued(stay.id)).toBe(true);
		}
	});
});
