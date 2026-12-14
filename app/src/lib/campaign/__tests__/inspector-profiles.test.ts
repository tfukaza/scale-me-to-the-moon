import { describe, expect, it } from 'vitest';
import { chapters, chapterLocation } from '../chapters';
import { attach, install, portsMatch, toolkit, validInstallation, type Installation, type Installed, type Tool } from '../equipment';
import {
	capacityField,
	workshopTools,
	inspectorSettings,
	recipeControl,
	resetSavedSetting,
	setInspectorField,
} from '../inspector-profiles';
import { lessonHandoffs } from '../learning-lab';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { brokerIssue } from '../job-network';
import { prepare, solve } from './lab-solutions';
import { isLabWorkload } from '../lab-profiles';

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

describe('Scenario inspectors', () => {
	it('covers every workload and can focus every lesson handoff', () => {
		const goals = chapters.flatMap((chapter) => chapter.workloads.filter(id => !isLabWorkload(id)).map(id => ({ id, tier: chapter.tier })));
		const ids = goals.map(goal => goal.id);
		expect(Object.keys(lessonHandoffs).filter(id => !isLabWorkload(id)).sort()).toEqual([...ids].sort());
		expect(toolkit('New Grad')).toHaveLength(19);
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

	it.each(chapters.filter(c => c.workloads.length > 1))('$title keeps the same tools and controls across goals', chapter => {
		const [first, ...rest] = chapter.workloads;
		const board = boardFor(first);
		for (const tool of toolkit(chapter.tier)) {
			const node = machine(board, tool);
			if (tool === 'queue') node.settings.discipline = 'Strict priority';
			const menu = (goal: string) => inspectorSettings(goal, chapter.tier, node, board);
			for (const goal of rest) {
				expect(workshopTools(goal, chapter.tier)).toEqual(workshopTools(first, chapter.tier));
				expect(menu(goal), goal + '/' + tool).toEqual(menu(first));
			}
		}
	});

	it.each(chapters.filter(c => !c.hidden))('$title preserves edited inspector controls on reload and goal changes', chapter => {
		const { tier, workloads } = chapter;
		for (const goal of workloads) {
			const edited = boardFor(goal);
			if (isLabWorkload(goal)) prepare(goal, edited);
			else solve(goal, edited);
			const restored: unknown = JSON.parse(JSON.stringify(edited));
			if (!validInstallation(restored, tier)) throw new Error('Invalid saved board for ' + goal);
			for (const node of restored.nodes) {
				const original = edited.nodes.find(n => n.id === node.id)!;
				const before = inspectorSettings(goal, tier, original, edited);
				for (const next of workloads) {
					expect(inspectorSettings(next, tier, node, restored), goal + ' → ' + next + '/' + node.id).toEqual(before);
				}
			}
		}
	});

	it.each(chapters.filter(c => c.workloads.length > 1))('$title keeps the same cable rules across goals', chapter => {
		const [first, ...rest] = chapter.workloads;
		const board = boardFor(first);
		const nodes = toolkit(chapter.tier).map(tool => machine(board, tool));
		for (const from of nodes) for (const to of nodes) {
			if (from === to || !portsMatch(from.tool, to.tool)) continue;
			const allowed = (id: string) => !brokerIssue(id, from, to);
			for (const id of rest) expect(allowed(id), id + '/' + from.tool + ' → ' + to.tool).toBe(allowed(first));
		}
	});

	it('requires RabbitMQ for both Lost acknowledgement goals', () => {
		for (const id of ['idempotent-writes', 'dead-letters']) {
			const board = boardFor(id);
			const worker = machine(board, 'worker');
			expect(brokerIssue(id, machine(board, 'app'), worker)).toContain('RabbitMQ');
			expect(brokerIssue(id, machine(board, 'queue'), worker)).toBe('');
		}
	});

	it('keeps both Night Shift endpoint assignments visible and editable through the policy and rate limit goals', () => {
		const board = boardFor('api-gateway');
		const feed = machine(board, 'app');
		const search = install(board, 'app', 360, 380);
		const gateway = machine(board, 'gateway');
		attach(board, gateway, search);
		edit('api-gateway', search, board, 'endpoint', '/api/search');
		edit('api-gateway', gateway, board, recipeControl('api-gateway', 'route'), 'Match endpoint');
		expect(measure(installedMission('api-gateway', board), {}, 7143).passed).toBe(true);
		for (const id of ['the-night-shift-policy', 'ingress-rate-limit']) {
			for (const node of [feed, search]) {
				const fields = inspectorSettings(id, 'New Grad', node, board).editable;
				expect(fields.map(f => f.key)).toEqual(['endpoint', 'read', 'write']);
				expect(fields[0].value).toBe(node === feed ? '/api/feed' : '/api/search');
			}
			edit(id, search, board, 'endpoint', '/api/feed');
			edit(id, search, board, 'endpoint', '/api/search');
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
		const board = boardFor('location-index');
		const log = machine(board, 'log');
		log.settings.storage = '20 seconds';
		const shown = inspectorSettings('location-index', 'Junior', log, board);
		expect(shown.editable).toEqual([]);
		expect(shown.saved[0]).toMatchObject({ label: 'History retention', value: '20 seconds' });
		expect(log.settings.storage).toBe('20 seconds');
		resetSavedSetting(log, shown.saved[0]);
		expect(log.settings.storage).toBeUndefined();
		expect(inspectorSettings('location-index', 'Junior', log, board).saved).toEqual([]);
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
