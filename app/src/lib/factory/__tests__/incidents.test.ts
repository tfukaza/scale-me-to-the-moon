import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { offers, place, starter, type Board, type Offer } from '../topology';
import { endOfService, inWindow, planIncident } from '../incidents';
import { Clickstream, starterPipeline, type Pipeline } from '../clickstream';

const relay = offers.find((o) => o.id === 'relay')!;
const archive = offers.find((o) => o.id === 'archive')!;
function run(offer: Offer, board: Board, seed: number) {
	const sim = new Factory(board, offer, true, seed);
	while (sim.active) sim.tick();
	return sim;
}
function clicks(config: Pipeline, seed: number) {
	const sim = new Clickstream(config, seed);
	while (!sim.done) sim.tick();
	return sim;
}
describe('incident timing', () => {
	it('accounts exactly for service spanning the leading and trailing edges of a disk slowdown', () => {
		const event = planIncident('disk-pressure', 17, [{ id: 'db', label: 'Main' }]);
		const start = event.start * 1000,
			end = event.end * 1000;
		expect(endOfService(start - 5, 10, event, 'db')).toBe(start + 20);
		expect(endOfService(end - 4, 10, event, 'db')).toBe(end + 9);
		expect(endOfService(start, 10, event, 'replica')).toBe(start + 10);
		expect(inWindow(event, end)).toBe(false);
	});
	it('replays identical trials, varies targets and onset across seeds, and leaves live service alone', () => {
		const a = run(relay, starter(), 93),
			b = run(relay, starter(), 93);
		expect(a.incident).toEqual(b.incident);
		expect(a.result()).toEqual(b.result());
		expect(a.events).toEqual(b.events);
		expect(new Factory(starter(), relay).incident).toBeNull();
		const targets = starter().nodes.filter((n) => n.kind === 'app');
		const plans = Array.from({ length: 80 }, (_, i) =>
			planIncident('app-outage', 7919 * i, targets),
		);
		expect(new Set(plans.map((p) => p.target)).size).toBe(2);
		expect(new Set(plans.map((p) => p.start)).size).toBeGreaterThan(8);
	});
	it('shows outage, recovery and a failed request when health checks are disabled', () => {
		const b = starter();
		b.nodes[1].healthChecks = false;
		const sim = run(relay, b, 11);
		expect(sim.impact.faults).toBeGreaterThan(0);
		expect(sim.incidentExample?.failure).toContain('offline');
		expect(sim.events.find((e) => e.tag === 'RECOVERY')?.time).toBe(sim.incident!.end);
		expect(sim.condition(sim.incident!.target)).toBe('');
	});
});
describe('advanced contract balance', () => {
	it('rewards spare compute and storage isolation across eight forecasts', () => {
		for (const seed of [7, 127, 4827, 10171, 21497, 75341, 159683, 992119]) {
			const spare = starter();
			place(spare, 'app', 650, 180);
			place(spare, 'cache', 760, 70);
			const scale = starter();
			scale.nodes.filter((n) => n.kind === 'app').forEach((n) => (n.level = 2));
			scale.nodes[4].level = 2;
			expect(run(relay, spare, seed).result().passed).toBe(true);
			expect(run(relay, scale, seed).result().passed).toBe(true);
			const cache = starter();
			place(cache, 'cache', 700, 100);
			expect(run(relay, cache, seed).result().passed).toBe(false);
			expect(run(archive, cache, seed).result().passed).toBe(true);
			const replica = starter();
			place(replica, 'replica', 700, 100)!.level = 2;
			replica.replicaShare = 100;
			expect(run(archive, replica, seed).result().passed).toBe(true);
			expect(run(archive, starter(), seed).result().passed).toBe(false);
		}
	}, 20000);
	it('exposes redirect loss separately from lag and permits two different payout paths', () => {
		const cfg = starterPipeline();
		for (const seed of [0, 10070, 59192, 781234]) {
			const base = clicks(cfg, seed);
			expect(base.incidentMisses).toBe(140);
			expect(base.result().passed).toBe(false);
			const mirrored = clicks({ ...cfg, mirror: true }, seed);
			const buffered = clicks({ ...cfg, mode: 'buffered' }, seed);
			expect(mirrored.result().passed).toBe(true);
			expect(buffered.result().passed).toBe(true);
			expect(buffered.peakBacklog).toBeGreaterThan(100);
			expect(mirrored.peakBacklog).toBe(0);
			const small = clicks({ ...cfg, mode: 'buffered', buffer: 40 }, seed);
			expect(small.incidentMisses).toBeGreaterThan(0);
			const slow = clicks({ ...cfg, workers: 1, mode: 'buffered', buffer: 240 }, seed);
			expect(slow.queue.length).toBeGreaterThan(0);
			expect(slow.counted + slow.queue.length).toBe(slow.acknowledged);
		}
	});
});
