import { it, expect } from 'vitest';
import { starter, solve } from '../feeds-design';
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
			app.settings.feedMode = 'Hybrid';
			for (const limit of ['8', '512']) {
				app.settings.feedLimit = limit;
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
	board.nodes.find((n) => n.tool === 'worker')!.settings.feedSlots = '2';
	const extra = plan(id, board, 7143).model;
	extra.advanceTo(duration);
	expect(extra.metrics()['Pending updates']).toBeLessThan(model.metrics()['Pending updates']);
	expect(extra.metrics()['List writes']).toBeGreaterThan(model.metrics()['List writes']);
});

it('uses only a wired projection route for background delivery', () => {
	const id = 'prepare-list';
	const board = starter(id);
	solve(id, board);
	board.links = board.links.filter(([from]) => from !== 'worker1');
	expect(plan(id, board, 7143).model.evidence?.()[0].issue).toContain('Celery');
});
