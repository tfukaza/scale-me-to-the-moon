import { describe, expect, it } from 'vitest';
import { starter, solve } from '../links-design';
import { goals, plan } from '../links-plan';

describe('Link workloads', () => {
	for (const goal of goals) it(goal.title, () => {
		const board = starter(goal.id);
		const run = () => {
			const { model, duration } = plan(goal.id, board, 7143);
			model.advanceTo(duration);
			const result = model.metrics();
			return goal.targets.filter(t => t.maximum ? result[t.metric] > t.threshold : result[t.metric] < t.threshold);
		};
		expect(run().length).toBeGreaterThan(0);
		solve(goal.id, board);
		expect(run()).toEqual([]);
	});
});

it('compares both ways to handle a hot creator, then replays a hot key on each design', () => {
	const board = starter('big-publisher');
	const db = board.nodes.find(n => n.tool === 'db')!, app = board.nodes.find(n => n.tool === 'app')!;
	const trial = (id: string, step = 18000) => {
		const { model, duration } = plan(id, board, 7143);
		for (let ms = step; ms <= duration; ms += step) model.advanceTo(ms);
		return model.metrics();
	};
	app.settings.diskPlan = 'Expanded';
	expect(trial('big-publisher')).toMatchObject({ 'Storage lease ($/hr)': 56, 'Timely publishes (%)': 100 });
	expect(trial('hot-link')['Timely redirects (%)']).toBeLessThan(95);
	app.settings.diskPlan = 'Standard';
	app.settings.buckets = '4';
	expect(trial('big-publisher')).toMatchObject({ 'Storage lease ($/hr)': 48, 'Timely publishes (%)': 100 });
	expect(trial('hot-link')['Timely redirects (%)']).toBeLessThan(95);
	app.settings.linkCache = 'Redis first';
	expect(trial('hot-link')['Stale redirects']).toBeGreaterThan(300);
	board.nodes.find(n => n.tool === 'cache')!.settings.ttl = '0.5';
	const result = trial('hot-link');
	expect(result['Redis hits']).toBeGreaterThan(4000);
	expect(result['Timely redirects (%)']).toBeGreaterThanOrEqual(95);
	expect(trial('hot-link', 100)).toEqual(result);
});

it('leaves the bottleneck unsolved after the optional Redis experiment', () => {
	const board = starter('big-publisher');
	board.nodes.find(n => n.tool === 'app')!.settings.linkCache = 'Redis first';
	const { model, duration } = plan('big-publisher', board, 7143);
	model.advanceTo(duration);
	expect(model.metrics()['Timely publishes (%)']).toBeLessThan(95);
});

it('charges for every installed server but routes only to wired shards', () => {
	const board = starter('split-links');
	solve('split-links',board);
	for (const count of [4,3,2,1]) {
		const {model,duration}=plan('split-links',board,7143);
		model.advanceTo(duration);
		const rows=model.evidence!()[0].rows;
		expect(rows).toHaveLength(count);
		expect(rows.every(row=>Number(row[1])>0 && Number(row[3])>0)).toBe(true);
		expect(model.metrics()['Storage lease ($/hr)']).toBe(48);
		board.links.pop();
	}
});
