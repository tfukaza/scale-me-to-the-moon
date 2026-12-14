import { describe, it, expect } from 'vitest';
import { aiGoals, reference } from '../ai-design';
import { findChapter } from '../chapters';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { measure } from '../runtime';
import { inspectorSettings, setInspectorField } from '../inspector-profiles';
import { attach, install, type Tool } from '../equipment';
describe('Staff interviews', () => {
	for (const g of aiGoals)
		it(g.id, () => {
			const board = starterInstallation(findChapter(g.chapter)!, g.id);
			const grade = () => measure(installedMission(g.id, board), {});
			expect(grade().passed).toBe(false);
			reference(board, g);
			const result = grade();
			expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
			expect(grade()).toEqual(result);
			const run = installedMission(g.id, board).start({});
			expect(run.liveSnapshot()['Latency p95 (ms)']).toBeUndefined();
			while (!run.done) run.step();
			expect(run.snapshot()).toEqual(result.metrics);
			for (const n of board.nodes) {
				const fields = inspectorSettings(g.id, 'Staff', n, board).editable;
				for (const f of fields) {
					expect(f.unavailable).toBe(false);
					if (g.chapter === 'agent-platform') {
						expect(f.key).toMatch(
							/^(lane|discipline|preferred|ack|deliveries|workflow|tracking|\$level|queue\/mode\/Processing|uploadIntake\/(poll|backoff)\/.*)$/,
						);
						continue;
					}
					expect(f.key).toMatch(
						/^(lane|write|dedup|workflow|tracking|\$level|read|cacheOrder|ttl|writes|resume)$/,
					);
				}
			}
			board.links.length = 0;
			expect(grade().passed).toBe(false);
		});
});
function solved(id: string) {
	const g = aiGoals.find((g) => g.chapter === id && g.stress)!;
	const b = starterInstallation(findChapter(id)!, g.id);
	reference(b, g);
	const node = (tool: Tool) => b.nodes.find((n) => n.tool === tool)!;
	const grade = () => measure(installedMission(g.id, b), {});
	const setting = (tool: Tool, key: string, value: string) => {
		const n = node(tool);
		const field = inspectorSettings(g.id, 'Staff', n, b).editable.find((f) => f.key === key)!;
		expect(setInspectorField(n, field, value)).toBe(true);
	};
	return { b, g, grade, node, setting };
}
describe('Staff counterexamples', () => {
	for (const [id, tool, field, value, metric, expected] of [
		['knowledge-assistant', 'app', 'cacheOrder', 'On cache miss', 'Private passages', 2],
		['knowledge-assistant', 'index', 'resume', 'Latest offset', 'Stale citations', 2],
		['knowledge-assistant', 'cache', 'writes', 'Leave copy (write-around)', 'Stale citations', 2],
	] as const)
		it(id + ' ' + field + ' ' + value, () => {
			const { grade, setting } = solved(id);
			setting(tool, field, value);
			const result = grade();
			expect(result.passed).toBe(false);
			expect(result.metrics[metric]).toBe(expected);
		});
	it('cannot repair missing cables with a setting', () => {
		for (const [id, from, to] of [
			['agent-platform', 'worker', 'db'],
			['agent-platform', 'worker', 'cache'],
			['knowledge-assistant', 'log', 'index'],
			['llm-serving', 'queue', 'worker'],
		] as const) {
			const { b, node, grade } = solved(id);
			b.links = b.links.filter(([a, z]) => a !== node(from).id || z !== node(to).id);
			expect(grade().passed, id).toBe(false);
		}
	});
	it('keeps the chat promise when the archive worker can lend spare slots to chats', () => {
		const { b, node, grade, setting } = solved('llm-serving');
		const urgent = b.nodes.find((n) => n.settings.lane === 'Urgent')!;
		attach(b, urgent, node('worker'));
		expect(grade().passed).toBe(true);
		setting('queue', 'lane', 'All jobs');
		expect(grade().passed).toBe(false);
	});
	it('accepts two separate review workers using the same shared store', () => {
		const { b, node, grade, setting } = solved('agent-platform');
		setting('worker', '$level', '1');
		const worker = install(b, 'worker', 664, 370);
		attach(b, node('queue'), worker);
		attach(b, worker, node('cache'));
		attach(b, worker, node('db'));
		expect(grade().passed).toBe(true);
	});
});

describe('Platform promises', () => {
	it('keeps a specialist decision pending when only Node.js can write', () => {
		const { b, node, grade } = solved('agent-platform');
		b.links = b.links.filter(([a, z]) => a !== node('worker').id || z !== node('db').id);
		const result = grade();
		expect(result.metrics['Correct outcomes']).toBe(6);
		expect(result.evidence?.[0].rows.some((row) => row.includes('No write to PostgreSQL'))).toBe(true);
	});
	it('exposes missing IDs, excessive reads and slow observation separately', () => {
		const { grade, setting } = solved('agent-platform');
		setting('app', 'queue/mode/Processing', 'Before handoff');
		expect(grade().metrics['Unknown IDs']).toBeGreaterThan(0);
		setting('app', 'queue/mode/Processing', 'Buffered');
		setting('fiber', 'uploadIntake/poll/Polling interval', '100');
		expect(grade().metrics['Status reads']).toBeGreaterThan(150);
		setting('fiber', 'uploadIntake/poll/Polling interval', '1000');
		expect(grade().metrics['Visibility max (ms)']).toBeGreaterThan(350);
	});
	for (const [ack, attempts, tracking, lost, replayed] of [
		['On handoff', '3', 'PostgreSQL', 2, 0],
		['After commit', '1', 'PostgreSQL', 2, 0],
		['After commit', '3', 'Memory', 0, 5],
		['After commit', '3', 'PostgreSQL', 0, 0],
	] as const)
		it([ack, attempts, tracking].join(' '), () => {
			const g = aiGoals.find((g) => g.id === 'platform-recovery')!;
			const b = starterInstallation(findChapter(g.chapter)!, g.id);
			reference(b, g);
			Object.assign(b.nodes.find((n) => n.settings.lane === 'Background')!.settings, {
				ack,
				deliveries: attempts,
			});
			b.nodes.find((n) => n.tool === 'app')!.settings.tracking = tracking;
			const result = measure(installedMission(g.id, b), {});
			expect(result.metrics).toMatchObject({
				'Lost runs': lost,
				'Repeated checks': replayed,
				'Correct outcomes': 15 - lost,
			});
			expect(result.passed).toBe(!lost && !replayed);
			expect(result.evidence?.[2].rows.map((row) => row[1])).toEqual(['File check', 'Tool wait']);
		});
	it('charges retries for capacity above the provider quota', () => {
		const g = aiGoals.find((g) => g.id === 'platform-surge')!;
		const b = starterInstallation(findChapter(g.chapter)!, g.id);
		b.nodes.find((n) => n.tool === 'worker')!.level = 4;
		expect(measure(installedMission(g.id, b), {}).metrics['Provider retries']).toBeGreaterThan(0);
	});
});

it('can serve status from two API hosts sharing one database through NGINX', () => {
	const goal = aiGoals.find((g) => g.id === 'platform-surge')!;
	const board = starterInstallation(findChapter(goal.chapter)!, goal.id);
	reference(board, goal);
	const node = (tool: Tool) => board.nodes.find((n) => n.tool === tool)!;
	const first = node('app');
	first.level = 1;
	board.links = board.links.filter(([from]) => from !== node('fiber').id);
	const gateway = install(board, 'gateway', 180, 220);
	const second = install(board, 'app', 300, 410);
	second.settings = { ...first.settings };
	attach(board, node('fiber'), gateway);
	attach(board, gateway, first);
	attach(board, gateway, second);
	attach(board, second, node('db'));
	for (const q of board.nodes.filter((n) => n.tool === 'queue')) attach(board, second, q);
	const grade = () => measure(installedMission(goal.id, board), {});
	const result = grade();
	expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
	board.links = board.links.filter(([a, b]) => a !== second.id || b !== node('db').id);
	expect(grade().passed).toBe(false);
});
