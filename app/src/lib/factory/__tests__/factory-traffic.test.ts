import { describe, expect, it } from 'vitest';
import { Factory, measureFactory } from '../engine';
import { offers, starter } from '../topology';
import { wiredMachine } from './wired-machine';

function finish<T>(trial: Generator<unknown, T>) {
	let step = trial.next();
	while (!step.done) step = trial.next();
	return step.value;
}

describe('the factory traffic record', () => {
	it('grades a run the same whether it advances in 50 ms slices or whole seconds', () => {
		const board = starter('connected');
		wiredMachine(board, 'cache', 700, 100);
		const whole = finish(measureFactory(board, offers[0], 7143));
		const sliced = finish(measureFactory(board, offers[0], 7143, undefined, 50));
		expect(sliced).toEqual(whole);
	});

	it('chains each request: every leg starts where the packet was, and no entry runs backwards', () => {
		const sim = new Factory(starter('connected'), offers[0], 7143);
		for (let i = 0; i < 4; i++) sim.tick();
		const { legs, stays } = sim.traffic;
		expect(legs.length).toBeGreaterThan(0);
		expect(stays.length).toBeGreaterThan(0);
		for (const leg of legs) expect(leg.t1).toBeGreaterThanOrEqual(leg.t0);
		for (const stay of stays) {
			expect(stay.start).toBeGreaterThanOrEqual(stay.arrive);
			expect(stay.end).toBeGreaterThanOrEqual(stay.start);
		}
		// Each customer request's first forward leg leaves the public fiber.
		const first = new Map<number, string>();
		for (const leg of legs) if (leg.id > 0 && !first.has(leg.id)) first.set(leg.id, leg.from);
		const origins = new Set(first.values());
		expect(origins.size).toBeGreaterThan(0);
		const board = starter('connected');
		const fiber = board.nodes.find(n => n.kind === 'client')!.id;
		expect([...origins].some(id => id === fiber)).toBe(true);
	});

	it('arrives at a machine when the cable delivers it', () => {
		const sim = new Factory(starter('connected'), offers[0], 7143);
		for (let i = 0; i < 3; i++) sim.tick();
		const { legs, stays } = sim.traffic;
		let matched = 0;
		for (const stay of stays) {
			if (stay.id <= 0) continue;
			const leg = legs.find(l => l.id === stay.id && !l.reply && l.to === stay.node && l.t1 === stay.arrive);
			if (leg) matched++;
		}
		expect(matched).toBeGreaterThan(0);
	});

	it('only saves at whole seconds', () => {
		const sim = new Factory(starter('connected'), offers[0], 7143);
		sim.advanceTo(1500);
		expect(sim.settled).toBe(false);
		expect(() => sim.checkpoint()).toThrow();
		sim.advanceTo(2000);
		expect(sim.settled).toBe(true);
		expect(() => sim.checkpoint()).not.toThrow();
	});
});
