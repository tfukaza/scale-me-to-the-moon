import { it, expect } from 'vitest';
import { attach, install } from '../equipment';
import { restoreFeeds, starter, solve } from '../feeds-design';
import { goals, plan } from '../feeds-plan';

for (const goal of goals)
	it(goal.id + ' responds to preparation work and yields the same replay at any speed', () => {
		const b = starter(goal.id);
		function run(skip: boolean) {
			const { model, duration, interval } = plan(goal.id, b, 7143);
			if (!skip) for (let ms = interval; ms < duration; ms += interval) model.advanceTo(ms);
			model.advanceTo(duration);
			return model.metrics();
		}
		const passed = (m: Readonly<Record<string, number>>) =>
			goal.targets.every((t) => (t.maximum ? m[t.metric] <= t.threshold : m[t.metric] >= t.threshold));
		const before = run(false);
		expect(passed(before)).toBe(false);
		if (goal.id === 'mixed-audience') {
			const app = b.nodes.find((n) => n.tool === 'app')!;
			app.settings.readList = 'Enabled';
			for (const limit of ['8', '512']) {
				app.settings.deliveryMax = limit;
				app.settings.directAbove = limit;
				expect(passed(run(true))).toBe(false);
			}
		}
		solve(goal.id, b);
		const after = run(false);
		expect(passed(after)).toBe(true);
		expect(after).toEqual(run(true));
	});

it('tracks stale lists, queued work and the cost of draining the backlog', () => {
	const id = 'delivery-backlog';
	const board = starter(id);
	const { model, duration } = plan(id, board, 7143);
	expect(model.planned?.map((event) => event.at)).toEqual([0.2, 0.8, 2, 2.6, 3.8, 4.4]);
	model.advanceTo(duration);
	expect(model.metrics()['Outdated lists']).toBeGreaterThan(0);
	expect(model.metrics()['Pending updates']).toBeGreaterThan(0);
	board.nodes.find((n) => n.tool === 'app')!.settings.deliveryMax = 'Never';
	const empty = plan(id, board, 7143).model;
	empty.advanceTo(duration);
	expect(empty.metrics()['Pending updates']).toBe(0);
	expect(empty.metrics()['Missing stories']).toBeGreaterThan(0);
});

it('uses only a wired projection route for background delivery', () => {
	const id = 'prepare-list';
	const board = starter(id);
	solve(id, board);
	board.links = board.links.filter(([from]) => from !== 'worker1');
	expect(plan(id, board, 7143).model.evidence?.()[0].issue).toContain('Celery');
});

it('shares only completed writer lookups and measures stale hits, expiry and invalidation', () => {
	const id = 'mixed-audience';
	const board = starter(id);
	solve(id, board);
	const app = board.nodes.find(n => n.tool === 'app')!;
	const run = () => {
		const {model, duration} = plan(id, board, 7143);
		model.advanceTo(duration);
		return model.metrics();
	};
	const plain = run();
	expect(plain['Database lookups']).toBe(96);
	const cache = install(board, 'cache', 256, 0);
	expect(run()).toEqual(plain);
	attach(board, app, cache);
	const stale = run();
	expect(stale['Cache misses']).toBe(8);
	expect(stale['Missing stories']).toBeGreaterThan(0);
	cache.settings.ttl = '1';
	const expired = run();
	expect(expired['Cache hits']).toBe(24);
	expect(expired['Timely current lists (%)']).toBe(100);
	cache.settings.ttl = '8';
	cache.settings.writes = 'Delete copy (invalidate)';
	const fresh = run();
	expect(fresh['Database lookups']).toBe(64);
	expect(fresh['Timely current lists (%)']).toBe(100);
	expect(fresh['Longest visit (ms)']).toBeLessThanOrEqual(200);
	app.settings.directAbove = 'All';
	const overlapping = run();
	expect(overlapping['Duplicate IDs']).toBeGreaterThan(0);
	expect(overlapping['Timely current lists (%)']).toBeLessThan(95);
});

it('restores old Junior routing without modifying Tutorial controls', () => {
	const board = starter('prepare-list');
	const app = board.nodes.find(n => n.tool === 'app')!;
	restoreFeeds('reading-list', board);
	expect(app.settings.feedMode).toBe('Build on read');
	app.settings.feedMode = 'Hybrid';
	app.settings.feedLimit = '32';
	restoreFeeds('celebrity', board);
	expect(app.settings).toMatchObject({deliveryMax:'32', directAbove:'32', readList:'Enabled'});
	expect(app.settings.feedMode).toBeUndefined();
});
