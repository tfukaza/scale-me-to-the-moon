import { describe, expect, it } from 'vitest';
import { chapters, chapterLocation } from '../chapters';
import { attach, install, toolkit, type Installation, type Installed, type Tool } from '../equipment';
import {
	capacityField,
	inspectorProfiles,
	inspectorSettings,
	recipeControl,
	resetSavedSetting,
	setInspectorField,
} from '../inspector-profiles';
import { lessonHandoffs } from '../learning-lab';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { labProfiles } from '../lab-profiles';

function boardFor(id: string) {
	const { chapter, workload } = chapterLocation(id)!;
	return starterInstallation(chapter, workload);
}

function machine(board: Installation, tool: Tool) {
	return board.nodes.find((node) => node.tool === tool) ?? install(board, tool, 350, 390);
}

function edit(id: string, node: Installed, board: Installation, key: string, value: string) {
	const field = inspectorSettings(id, 'New Grad', node, board).editable.find((field) => field.key === key);
	expect(field, key).toBeDefined();
	expect(setInspectorField(node, field!, value), key + '=' + value).toBe(true);
}

describe('New Grad inspectors', () => {
	it('covers every workload and can focus every lesson handoff', () => {
		const goals = chapters.flatMap((chapter) => chapter.workloads.filter(id => !labProfiles[id]).map(id => ({ id, tier: chapter.tier })));
		const ids = goals.map(goal => goal.id);
		expect(Object.keys(inspectorProfiles).sort()).toEqual([...ids].sort());
		expect(Object.keys(lessonHandoffs).filter(id => !labProfiles[id]).sort()).toEqual([...ids].sort());
		expect(toolkit('New Grad')).toHaveLength(18);
		for (const { id, tier } of goals) {
			const board = boardFor(id);
			const handoff = lessonHandoffs[id];
			for (const tool of toolkit(tier)) {
				const node = machine(board, tool);
				if (tool === 'queue') node.settings.discipline = 'Weighted 2:1';
				const { editable } = inspectorSettings(id, tier, node, board);
				expect(editable.length, id + '/' + tool).toBeLessThanOrEqual(8);
				expect(new Set(editable.map((field) => field.key)).size).toBe(editable.length);
				for (const field of editable) expect(field.choices.length).toBeGreaterThan(1);
				if ((tool === handoff.tool || tool === handoff.alternative) && handoff.field)
					expect(
						editable.map((field) => field.key),
						id,
					).toContain(handoff.field);
			}
		}
	});

	it('preserves saved queue values and requires an explicit change to set a new class', () => {
		const board = boardFor('worker-capacity');
		const queue = machine(board, 'queue');
		const fields = (id: string) => inspectorSettings(id, 'New Grad', queue, board).editable;
		expect(fields('worker-capacity').find((field) => field.key === 'preferred')).toBeUndefined();
		edit('worker-capacity', queue, board, 'discipline', 'Strict priority');
		edit('worker-capacity', queue, board, 'preferred', 'Preview');
		const dispatch = fields('priority-fairness').find((field) => field.key === 'preferred')!;
		expect(dispatch.value).toBe('Preview');
		expect(dispatch.unavailable).toBe(true);
		expect(dispatch.choices.map((choice) => choice.value)).toEqual(['None', 'urgent', 'routine']);
		expect(fields('worker-capacity').find((field) => field.key === 'preferred')?.value).toBe('Preview');
		expect(setInspectorField(queue, dispatch, 'HD')).toBe(false);
		expect(queue.settings.preferred).toBe('Preview');
	});

	it('shows effective carried settings with an explicit reset', () => {
		const board = boardFor('chat-reconnect');
		const log = machine(board, 'log');
		log.settings.storage = '20 seconds';
		const shown = inspectorSettings('chat-reconnect', 'New Grad', log, board);
		expect(shown.editable).toEqual([]);
		expect(shown.saved[0]).toMatchObject({ label: 'History retention', value: '20 seconds' });
		expect(log.settings.storage).toBe('20 seconds');
		resetSavedSetting(log, shown.saved[0]);
		expect(log.settings.storage).toBeUndefined();
		expect(inspectorSettings('chat-reconnect', 'New Grad', log, board).saved).toEqual([]);
	});

	it('sizes PgBouncer to what PostgreSQL runs well, not to its default', () => {
		const id = 'connection-pool';
		const board = boardFor(id);
		const pool = machine(board, 'pool'), app = machine(board, 'app'), db = machine(board, 'db');
		attach(board, app, pool);
		attach(board, pool, db);
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		const run = () => measure(installedMission(id, board), {}, 7143);
		expect(run()).toMatchObject({ passed: false, metrics: { 'Peak database connections': 20 } });
		edit(id, pool, board, 'connections', '10');
		expect(run()).toMatchObject({ passed: true, metrics: { 'Peak database connections': 10, 'Installed lease ($/hr)': 43 } });
	});

	it('trades cache lease for extra entries while preserving the fixed-size lesson', () => {
		const id = 'cache-eviction';
		const board = boardFor(id);
		const cache = machine(board, 'cache');
		attach(board, machine(board, 'app'), cache);
		attach(board, cache, machine(board, 'db'));
		const run = () => measure(installedMission(id, board), {}, 7143);
		expect(run()).toMatchObject({
			passed: false,
			metrics: { 'Cache hits': 1, 'Cache hits with archive last': 2 },
		});
		edit(id, cache, board, 'eviction', 'Least recently used');
		expect(run()).toMatchObject({
			passed: true,
			metrics: { 'Cache hits': 2, 'Cache hits with archive last': 1, 'Redis lease ($/hr)': 5 },
		});
		edit(id, cache, board, 'eviction', 'First in, first out');
		edit(id, cache, board, capacityField, '2');
		expect(run()).toMatchObject({
			passed: true,
			metrics: { 'Cache hits': 2, 'Cache hits with archive last': 2, 'Redis lease ($/hr)': 10 },
		});
		edit(id, cache, board, capacityField, '3');
		expect(run()).toMatchObject({ passed: false, metrics: { 'Redis lease ($/hr)': 15 } });
	});
});
