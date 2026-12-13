import { wiredMachine } from './wired-machine';
import { describe, expect, it } from 'vitest';
import { Factory, forecastFactory, qualifyFactory } from '../engine';
import { link, offers, place, starter, uninstall, type Board, type Offer } from '../topology';
import { endOfService, inWindow, planIncident } from '../incidents';
import { Clickstream, lease, starterPipeline, type ClickProfile, type Pipeline } from '../clickstream';
import { testPipeline } from '../stress';

const relay = offers.find((o) => o.id === 'relay')!;
const archive = offers.find((o) => o.id === 'archive')!;
function run(offer: Offer, board: Board, seed: number) {
	const sim = new Factory(board, offer, seed);
	for (let i = 0; i < 65; i++) sim.tick();
	return sim;
}
function clicks(config: Pipeline, seed: number) {
	const sim = new Clickstream(config, seed);
	while (!sim.done) sim.tick();
	return sim;
}
describe('incident timing', () => {
	it('requires robust Clickstream designs and replays each named profile exactly', () => {
		const starter = starterPipeline();
		const near = testPipeline({ ...starter, mode: 'buffered' }, 7143);
		expect(near.filter(row => row.passed)).toHaveLength(7);
		expect(near.find(row => row.profile.id === 'long-peak')).toMatchObject({
			offered: 576, redirects: 508, missingRedirects: 68, peakBacklog: 160, passed: false,
		});
		const mirrored = testPipeline({ ...starter, mirror: true }, 7143);
		expect(mirrored.filter(row => !row.passed).map(row => row.profile.id)).toEqual(['recovery-burst', 'outage-burst']);
		expect(mirrored.find(row => row.profile.id === 'outage-burst')?.lateRedirects).toBeGreaterThan(0);
		for (const [config, cost] of [
			[{ ...starter, mode: 'buffered' as const, buffer: 240 }, 30],
			[{ ...starter, workers: 3, mirror: true }, 38],
		] as const) {
			expect(lease(config)).toBe(cost);
			const suite = testPipeline(config, 7143);
			expect(suite).toHaveLength(8);
			expect(suite.every(row => row.passed)).toBe(true);
			for (const row of suite) {
				const test = new Clickstream(config, row.seed, 0, row.profile);
				while (!test.done) test.tick();
				expect(test.incident).toMatchObject({ start: row.start, end: row.end });
				expect(test.countedByClose).toBe(row.counted);
				expect(test.onTime).toBe(row.redirects);
				expect(test.lateRedirects).toBe(row.lateRedirects);
				expect(test.missing).toBe(row.missingRedirects);
				expect(test.onTime + test.lateRedirects + test.missing).toBe(row.offered);
				expect(test.settlementWait).toEqual(row.settlementWait);
				expect(test.settlementWait).toHaveLength(test.counted);
			}
		}
	});
	it('grades individual redirects at the inclusive 200 ms deadline', () => {
		for (const [rate, exactTimes] of [[19, [199, 200]], [24, [201]]] as const) {
			const profile: ClickProfile = { id: 'deadline', name: 'Deadline', base: rate, surge: { start: 0, end: 0, rate }, outage: [10, 11] };
			const sim = new Clickstream(starterPipeline(), 7143, 0, profile);
			sim.tick();
			sim.tick();
			expect(sim.redirectTimes).toEqual(expect.arrayContaining([...exactTimes]));
			expect(sim.onTime).toBe(sim.redirectTimes.filter(time => time <= 200).length);
			expect(sim.lateRedirects).toBe(sim.redirectTimes.filter(time => time > 200).length);
		}
	});
	it('credits cross-boundary redirects but freezes the count at 01:00 before draining', () => {
		for (const [rate, byClose] of [[8, 8], [9, 8]]) {
			const profile: ClickProfile = { id: 'close', name: 'Close', base: 0, surge: { start: 59, end: 60, rate }, outage: [10, 11] };
			const sim = new Clickstream(starterPipeline(), 7143, 10, profile);
			while (sim.time < 60) sim.tick();
			expect(sim.pendingRedirects).toBe(1);
			sim.tick();
			expect(sim.onTime).toBe(rate);
			expect(sim.countedByClose).toBe(byClose);
			while (!sim.done) sim.tick();
			expect(sim.time).toBe(70);
			expect(sim.late).toBe(rate - byClose);
		}
	});
	it('retries an interrupted buffered count without sending or settling a click twice', () => {
		const profile: ClickProfile = { id: 'edge', name: 'Edge', base: 0, surge: { start: 0, end: 1, rate: 8 }, outage: [1, 3] };
		const cfg = starterPipeline();
		const inline = new Clickstream({ ...cfg, mirror: true }, 7143, 0, profile);
		const buffered = new Clickstream({ ...cfg, mode: 'buffered' }, 7143, 0, profile);
		while (buffered.time < 3) {
			inline.tick();
			buffered.tick();
		}
		expect(inline.counted).toBe(7);
		expect(inline.missing).toBe(1);
		expect(buffered.onTime).toBe(8);
		expect(buffered.backlog).toBe(1);
		expect(buffered.counted).toBe(7);
		buffered.tick();
		expect(buffered.counted).toBe(8);
		expect(buffered.backlog).toBe(0);
		buffered.retryLastReceipt();
		expect(buffered.duplicateReceipts).toBe(1);
		expect(buffered.settlementWait).toHaveLength(8);
		expect(buffered.counted).toBe(8);
	});
	it('accounts exactly for service spanning the leading and trailing edges of a disk slowdown', () => {
		const event = planIncident('disk-pressure', 17, [{ id: 'db', label: 'Main' }]);
		const start = event.start * 1000,
			end = event.end * 1000;
		// 5 ms before the slowdown, then the other 5 ms of work take twice as long.
		expect(endOfService(start - 5, 10, event, 'db')).toBe(start + 10);
		// 4 ms inside the slowdown cover 2 ms of work; the remaining 8 ms run at full speed.
		expect(endOfService(end - 4, 10, event, 'db')).toBe(end + 8);
		expect(endOfService(start, 10, event, 'replica')).toBe(start + 10);
		expect(inWindow(event, end)).toBe(false);
	});
	it('reproduces seeded surges and waits for a working route before scheduling an incident', () => {
		const a = run(relay, starter('connected'), 93),
			b = run(relay, starter('connected'), 93);
		expect(a.incident).toEqual(b.incident);
		expect(a.surges.last).toEqual(b.surges.last);
		expect(a.events).toEqual(b.events);
		expect(new Factory(starter('connected'), relay).incident).toBeNull();
		const targets = starter('connected').nodes.filter((n) => n.kind === 'app');
		const plans = Array.from({ length: 80 }, (_, i) =>
			planIncident('app-outage', 7919 * i, targets),
		);
		expect(new Set(plans.map((p) => p.target)).size).toBe(2);
		expect(new Set(plans.map((p) => p.start)).size).toBeGreaterThan(8);
	});
	it('shows outage, recovery and a failed request when health checks are disabled', () => {
		const b = starter('connected');
		b.nodes[1].healthChecks = false;
		// Size the database for the surge so the outage, not a saturated queue, is what fails requests.
		b.nodes.find((n) => n.kind === 'primary')!.level = 2;
		const sim = run(relay, b, 11);
		expect(sim.impact.faults).toBeGreaterThan(0);
		expect(sim.incidentExample?.failure).toContain('offline');
		expect(sim.events.find((e) => e.tag === 'RECOVERY')?.time).toBe(sim.surges.last!.incident!.end);
		expect(sim.condition(sim.incident!.target)).toBe('');
	});
});
describe('advanced contract balance', () => {
	it('reports partial Orbital outages with the same work, budget, and fault cases', () => {
		const board = starter('connected');
		for (const node of board.nodes) if (node.kind === 'app' || node.kind === 'primary') node.level = 2;
		const balancer = board.nodes.find(node => node.kind === 'balance')!;
		const healthy = qualifyFactory(board, relay, 7143)!;
		balancer.healthChecks = false;
		const unhealthy = qualifyFactory(board, relay, 7143)!;
		expect(healthy).toMatchObject({ tested: 26, passed: 26, qualified: true, worst: { cost: 60 } });
		expect(unhealthy).toMatchObject({ tested: 26, passed: 0, qualified: false, worst: { cost: 60 } });
		expect(healthy.worst?.result.metrics?.outage?.secondsMeetingTarget).toBe(30);
		expect(unhealthy.worst?.result.metrics?.outage).toMatchObject({ demandSeconds: 30, secondsMeetingTarget: 18 });
		expect(unhealthy.worst?.result.metrics?.outage?.missing).toBeGreaterThan(650);
		expect(unhealthy.worst?.incidentExample?.failure).toContain('offline');
	});
	it('keeps app probes local to the load balancer rather than the direct fiber', () => {
		const board = starter('connected');
		for (const node of board.nodes) if (node.kind === 'app' || node.kind === 'primary') node.level = 2;
		const clients = board.nodes.find(node => node.kind === 'client')!;
		const balancer = board.nodes.find(node => node.kind === 'balance')!;
		uninstall(board, balancer.id);
		for (const app of board.nodes.filter(node => node.kind === 'app')) expect(link(board, clients, app)).toBe(true);
		const result = qualifyFactory(board, relay, 7143);
		expect(result).toMatchObject({ tested: 26, passed: 0, qualified: false });
		expect(result?.worst?.incidentExample?.failure).toContain('offline');
	});
	it('excludes disconnected fault decoys and qualifies every serving target and onset', () => {
		const board = starter('connected');
		wiredMachine(board, 'cache', 700, 100);
		uninstall(board, 'lb1');
		board.links = board.links.filter(([from, to]) => from !== 'app1' && to !== 'app1');
		const realApp = board.nodes.find(n => n.id === 'app2')!;
		realApp.level = 2;
		link(board, board.nodes[0], realApp);
		const decoy = qualifyFactory(board, relay, 7143)!;
		expect(decoy).toMatchObject({ tested: 13, passed: 0, qualified: false });
		expect(decoy.worst?.result.incident?.target).toBe('app2');
		const real = starter('connected');
		wiredMachine(real, 'app', 650, 180);
		wiredMachine(real, 'cache', 760, 70);
		expect(qualifyFactory(real, relay, 7143)).toMatchObject({ tested: 39, passed: 39, qualified: true });
	});
	it('chooses a serving fault target at onset and keeps it after live repair', () => {
		const board = starter('connected');
		wiredMachine(board, 'cache', 700, 100);
		const run = new Factory(board, relay, 7143);
		run.tick();
		expect(run.incident?.target).toBe('app1');
		uninstall(board, 'app1');
		const app = board.nodes.find(n => n.id === 'app2')!;
		app.level = 2;
		while (run.time <= run.incident!.start) run.tick();
		expect(run.incident?.target).toBe('app2');
		uninstall(board, 'app2');
		run.tick();
		expect(run.incident?.target).toBe('app2');
	});
	it('keeps an idle primary out of Archive Night coverage and preserves the fresh serving design', () => {
		const board = starter('connected');
		const primary = board.nodes.find(n => n.kind === 'primary')!;
		primary.level = 2;
		place(board, 'primary', 900, 400);
		const blocked = qualifyFactory(board, archive, 9999)!;
		expect(blocked).toMatchObject({ tested: 12, passed: 0, qualified: false });
		expect(blocked.worst?.result.incident?.target).toBe(primary.id);
		uninstall(board, 'primary2');
		const cache = wiredMachine(board, 'cache', 700, 100)!;
		cache.cachePolicy = { ttl: 3, entries: 32 };
		expect(qualifyFactory(board, archive, 7143)).toMatchObject({ tested: 12, passed: 0, qualified: false });
		cache.cachePolicy = { ttl: 0.5, entries: 32 };
		expect(qualifyFactory(board, archive, 7143)).toMatchObject({ tested: 12, passed: 12, qualified: true });
	});
	it('rewards spare compute and storage isolation across eight forecasts', () => {
		for (const seed of [7, 127, 4827, 10171, 21497, 75341, 159683, 992119]) {
			const spare = starter('connected');
			wiredMachine(spare, 'app', 650, 180);
			wiredMachine(spare, 'cache', 760, 70);
			const scale = starter('connected');
			scale.nodes.filter((n) => n.kind === 'app').forEach((n) => (n.level = 2));
			scale.nodes[4].level = 2;
			expect(run(relay, spare, seed).surges.last?.passed).toBe(true);
			expect(run(relay, scale, seed).surges.last?.passed).toBe(true);
			const cacheOnly = starter('connected');
			wiredMachine(cacheOnly, 'cache', 700, 100);
			expect(run(relay, cacheOnly, seed).surges.last?.passed).toBe(false);
		}
	}, 20000);
	it('grades Archive Night on fresh, timely public reads and preserves a path under budget', () => {
		const board = starter('connected');
		const cache = wiredMachine(board, 'cache', 700, 100)!;
		const longCache = forecastFactory(board, archive, 7143);
		expect(longCache.result.passed).toBe(false);
		expect(longCache.result.deadlineScore).toBeGreaterThan(97);
		expect(longCache.result.score).toBeLessThan(60);
		expect(longCache.result.staleReads).toBeGreaterThan(1000);
		expect(longCache.staleRead).toMatchObject({ kind: 'read', stale: true, ok: true, dataset: 'db1' });
		expect(longCache.staleRead!.version).toBeLessThan(longCache.staleRead!.expected);
		board.nodes.find(n => n.kind === 'primary')!.level = 2;
		cache.cachePolicy = { ttl: 0.5, entries: 32 };
		for (const seed of [7, 127, 4827, 10171, 21497, 75341, 159683, 992119]) {
			const result = forecastFactory(board, archive, seed);
			expect(result.result.passed).toBe(true);
			expect(result.cost).toBe(49);
		}
	});
	it('rejects an unrelated Archive Night cache origin even if its replies meet the deadline', () => {
		const board = starter('connected');
		const cache = wiredMachine(board, 'cache', 700, 100)!;
		const unrelated = place(board, 'primary', 900, 400)!;
		link(board, cache, unrelated);
		cache.writerId = unrelated.id;
		const forecast = forecastFactory(board, archive, 7143);
		expect(forecast.result.deadlineScore).toBeGreaterThan(95);
		expect(forecast.staleRead).toMatchObject({ dataset: unrelated.id, expectedDataset: 'db1', stale: true });
		expect(qualifyFactory(board, archive, 7143)).toMatchObject({ tested: 24, passed: 0, qualified: false });
	});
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
			expect(slow.backlog).toBeGreaterThan(0);
			expect(slow.counted + slow.backlog).toBe(slow.acknowledged);
		}
	});
});
