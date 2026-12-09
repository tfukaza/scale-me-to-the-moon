import { describe, expect, it } from 'vitest';
import { cases, designFor } from '../cases/catalog';
import { ScenarioCircuit, type Recipe, type Installation } from '../cases/recipe';
import { IncidentTrial } from '../cases/trial';
const brief = cases.find((b) => b.id === 'photo-wire')!;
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
		expect(t.result.achieved).toEqual([9]);
		expect(t.result.offered).toEqual([24]);
		expect(t.result.passed).toBe(true);
		expect(t.series(t.channels[0].id)).toEqual([37.5, 37.5, 37.5]);
	});
	it('keeps upstream losses in the customer denominator and admits staff uploads on their own path', () => {
		const t = new IncidentTrial(brief, {}, 7143);
		t.finish();
		const cut = t.frames[t.start],
			overlap = t.frames[t.start + 9];
		expect(cut.measures[0].offered).toBeGreaterThan(0);
		expect(cut.measures[0].achieved).toBe(0);
		expect(cut.measures[1].achieved).toBe(cut.measures[1].offered);
		expect(overlap.measures[1].offered).toBeGreaterThan(0);
		expect(overlap.measures[1].achieved).toBe(0);
		expect(overlap.phase).toContain('Backbone isolated');
		expect(overlap.phase).toContain('Index restarting');
		expect(overlap.stages['region.index'].up).toBe(false);
	});
	it('preserves state per installation and allows feedback only across a tick', () => {
		const writer = (id: string, arrivals: number): Installation => ({
			kind: 'stagedWrite',
			id,
			inputs: {
				arrivals,
				buffer: 16,
				primaryRate: { previous: 'gate.served' },
				reserved: 0,
				remaining: 0,
			},
		});
		const recipe: Recipe = {
			...brief.recipe,
			events: {},
			gauges: [{ label: 'Backlog', signal: 'one.pending' }],
			parts: [
				writer('one', 5),
				writer('two', 2),
				{ kind: 'service', id: 'gate', inputs: { requests: 'one.pending', capacity: 8 } },
			],
			promises: [
				{ label: 'First', served: 'one.placed', offered: 'traffic', goal: 90 },
				{ label: 'Second', served: 'two.placed', offered: 'traffic', goal: 90 },
			],
		};
		const sim = new ScenarioCircuit(recipe, {}, 7);
		expect(sim.step(0, 0, 9).gauges['one.pending']).toBe(5);
		expect(sim.step(1, 1, 9).measures.map((m) => m.achieved)).toEqual([5, 4]);
		expect(
			new ScenarioCircuit(recipe, {}, 7).step(0, 0, 9).measures.map((m) => m.achieved),
		).toEqual([0, 0]);
	});
	it('reports broken wires, repeated IDs, unknown controls, measurement typos and immediate cycles at installation', () => {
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
		expect(() =>
			compile([{ ...node, inputs: { ...node.inputs, requests: { previous: 'absent.served' } } }]),
		).toThrow(/previous-tick/);
		expect(() => compile([node], 'sample.typo')).toThrow(/measurement/);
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
