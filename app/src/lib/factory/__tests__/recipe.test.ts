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

describe('requests through a circuit', () => {
	const circuit = (parts: Installation[]) => new ScenarioCircuit({
		traffic: { base: 10, peak: 10, surge: [0, 1] }, events: {}, parts,
		promises: [{ label: 'Served', goal: 1, served: parts[0].id + '.served', offered: 'traffic' }],
	}, {}, 1);

	it('hands each part the requests the part before it passed on, by id', () => {
		const c = circuit([
			{ id: 'second', kind: 'service', inputs: { requests: 'first.served', capacity: 3 } },
			{ id: 'first', kind: 'service', inputs: { requests: 'traffic', capacity: 8 } },
		]);
		let next = 100;
		c.step(0, 0, 10, () => next++);
		const [first, second] = c.handling;
		const ids = Array.from({ length: 10 }, (_, i) => 100 + i);
		expect(first).toEqual({ part: 'first', from: 'traffic', terminal: false, given: ids,
			handled: { passed: ids.slice(0, 8), failed: ids.slice(8) } });
		expect(second).toEqual({ part: 'second', from: 'first', terminal: true, given: ids.slice(0, 8),
			handled: { passed: ids.slice(0, 3), failed: ids.slice(3, 8) } });
		// The next second names new requests and reports only its own.
		c.step(1, 1, 2, () => next++);
		expect(c.handling.map(h => h.given)).toEqual([[110, 111], [110, 111]]);
	});

	it('gives a second part on the same output requests of its own', () => {
		const c = circuit([
			{ id: 'first', kind: 'service', inputs: { requests: 'traffic', capacity: 4 } },
			{ id: 'one', kind: 'service', inputs: { requests: 'first.served', capacity: 9 } },
			{ id: 'two', kind: 'service', inputs: { requests: 'first.served', capacity: 9 } },
		]);
		c.step(0, 0, 6);
		const [first, one, two] = c.handling;
		expect(one.given).toEqual(first.handled.passed);
		expect(two.given).toHaveLength(4);
		expect(two.from).toBe('first');
		for (const id of two.given) expect(first.given).not.toContain(id);
		expect([first.terminal, one.terminal, two.terminal]).toEqual([false, true, true]);
	});

	it('names new requests for a part fed by a count that is not another part\'s passed requests', () => {
		const c = circuit([
			{ id: 'gate', kind: 'service', inputs: { requests: 'writes.pending', capacity: 9 } },
			{ id: 'writes', kind: 'stagedWrite', inputs: { arrivals: 'traffic', primaryRate: 0, reserved: 0, remaining: 0, buffer: 3 } },
			{ id: 'fixed', kind: 'service', inputs: { requests: 2, capacity: 9 } },
		]);
		c.step(0, 0, 5);
		const by = Object.fromEntries(c.handling.map(h => [h.part, h]));
		// Three uploads wait in staging, and the gate is told of three: they are requests of its own, from staging.
		expect(by.writes.handled.failed).toHaveLength(2);
		expect(by.gate).toMatchObject({ from: 'writes', terminal: true });
		expect(by.gate.given).toHaveLength(3);
		for (const id of by.gate.given) expect(by.writes.given).not.toContain(id);
		expect(by.fixed).toMatchObject({ from: 'traffic' });
		expect(by.fixed.given).toHaveLength(2);
	});

	it('follows every lab case: each part passes on exactly the requests its count says', () => {
		// The circuit refuses a part whose named requests and count disagree, so a full run of each case checks them.
		for (const b of cases) {
			const trial = new IncidentTrial(b, designFor(b), 7143);
			expect(() => trial.finish()).not.toThrow();
			const stream = trial.circuit.handling.map(h => h.part);
			expect(stream.length).toBeGreaterThan(0);
			expect(new Set(stream).size).toBe(stream.length);
		}
	});
});
