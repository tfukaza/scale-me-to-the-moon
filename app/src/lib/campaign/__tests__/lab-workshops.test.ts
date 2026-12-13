import { describe, expect, it, vi } from 'vitest';
import { footprintOccupied } from '../../factory/topology';
import { chapterStatus, workloadPassKey } from '../chapter-progress';
import { attach, install, toolkit, type Installation, type Installed, type Tool } from '../equipment';
import { capacityField, inspectorSettings, recipeControl, setInspectorField, workshopTools } from '../inspector-profiles';
import { chapterLocation, chapters } from '../chapters';
const rank = (id: string) => chapterLocation(id)!.chapter.tier;
import { isLabWorkload, labProfiles } from '../lab-profiles';
import { lessonHandoffs, lessons, observe } from '../learning-lab';
import { write } from '../progress';

import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { hasServingSpare, installedMission } from '../workshop-run';

function find(board: Installation, tool: Tool) {
	const node = board.nodes.find(node => node.tool === tool);
	if (!node) throw new Error('Missing ' + tool);
	return node;
}
function change(id: string, board: Installation, target: Tool | Installed, key: string, value: string) {
	const node = typeof target === 'string' ? find(board, target) : target;
	const field = inspectorSettings(id, rank(id), node, board).editable.find(field => field.key === key);
	if (!field) throw new Error('Missing editable setting ' + id + '/' + key);
	expect(setInspectorField(node, field, value), key).toBe(true);
}
function addWiredApp(id: string, board: Installation) {
	expect(workshopTools(id, rank(id))).toContain('app');
	const point = { x: 296, y: 370 };
	expect(footprintOccupied(board, point)).toBe(false);
	const spare = install(board, 'app', point.x, point.y);
	expect(attach(board, find(board, 'gateway'), spare)).toBe(true);
	expect(attach(board, spare, find(board, 'db'))).toBe(true);
	return spare;
}
/** Puts Cloudflare between the public fiber and the origin, as the first festival goal teaches. */
function addCdn(board: Installation) {
	const fiber = find(board, 'fiber'), app = find(board, 'app');
	const cdn = install(board, 'cdn', 296, 370);
	expect(attach(board, fiber, cdn)).toBe(true);
	expect(attach(board, cdn, app)).toBe(true);
	board.links = board.links.filter(([from, to]) => from !== fiber.id || to !== app.id);
}
function prepare(id: string, board: Installation) {
	const set = (tool: Tool, key: string, value: string) => change(id, board, tool, key, value);
	const policy = (tool: Tool, key: string, value: string, source = id) => set(tool, recipeControl(source, key), value);
	switch (id) {
		case 'three-tier-blog': policy('db','index','No author index'); break;
		case 'blog-schema-design':
			set('app','schemaStore','MongoDB');
			policy('mongo','index','Index newest posts by author');
			policy('mongo','layout','MongoDB embedded author');
			break;
		case 'blog-author-rename': set('app','schemaStore','PostgreSQL'); break;
		case 'market-day-policy': set('app', 'write', 'Listing owner'); set('db', 'ownershipCheck', 'At commit'); break;
		case 'firewall-rules': set('app', 'marketRoutes', 'Catalog and listings'); break;
		case 'edge-ticket':
		case 'edge-cdn':
			addCdn(board);
			policy('cdn', 'assets', id === 'edge-ticket' ? 'CDN + invalidate' : 'CDN + versioned URLs');
			break;
		case 'buffer-admission': policy('app', 'mode', 'Buffered'); break;
		case 'async-receipt':
			policy('app', 'mode', 'Buffered');
			policy('app', 'transport', 'Stream chunks');
			policy('app', 'cleanup', 'Discard staged chunks');
			break;
		case 'worker-ack':
		case 'dead-letters':
			set('queue', 'ack', 'After commit');
			set('db', 'dedup', 'Reuse receipt');
			if (id === 'dead-letters') { set('queue', 'deliveries', '3'); set('queue', 'retrySpacing', '2'); }
			break;
		case 'network-bandwidth':
		case 'server-queue':
			policy('fiber','bandwidth','128','network-bandwidth');
			policy('app','threads','16','cpu-contention');
			if (id === 'server-queue') policy('fiber','buffer','16','send-buffer');
			break;
		case 'packet-budget':
			policy('fiber', 'bandwidth', '64', 'network-bandwidth');
			policy('fiber', 'buffer', '16', 'send-buffer');
			policy('app', 'depth', '8', 'server-queue');
			policy('app', 'threads', '8', 'cpu-contention');
			break;
		case 'shared-workers-opening':
		case 'shared-workers':
			policy('encode', 'slots', '2');
			policy('encode', 'allocation', 'Lend idle slots');
			policy('app', 'pool', id === 'shared-workers' ? '4' : '3');
			break;
		case 'auction-night-check': set('db', 'check', 'Database commit'); break;
		case 'auction-night-queue':
		case 'auction-night-closing':
			set('db', 'check', 'Database commit');
			set('app', 'queue', 'Per auction');
			if (id === 'auction-night-closing') set('db', 'closing', 'clock < closesAt');
			break;
		case 'lose-an-app': addWiredApp(id, board); break;
		case 'survivor-capacity': addWiredApp(id, board); set('db', capacityField, '2'); break;
	}
}
const run = (id: string, board: Installation, variant?: string) => measure(installedMission(id, board, variant), {}, 7143);

const criticalDestinations: Partial<Record<string, Tool>> = {
	'three-tier-blog': 'db', 'firewall-rules': 'app', 'async-receipt': 'worker', 'buffer-admission': 'worker',
	'worker-ack': 'db', 'dead-letters': 'db', 'edge-ticket': 'cdn', 'edge-cdn': 'cdn', 'shared-workers': 'encode',
};

describe('Lab workshops', () => {
	const labChapters = chapters.filter(chapter => chapter.workloads.every(isLabWorkload));
	const goals = labChapters.flatMap(chapter => chapter.workloads.map(id => ({ chapter, id })));
	it('profiles the tools and settings for all 21 goals', () => {
		expect(labChapters).toHaveLength(9);
		expect(goals).toHaveLength(21);
		expect(Object.keys(labProfiles).sort()).toEqual(goals.map(goal => goal.id).sort());
		for (const { chapter, id } of goals) {
			const actual = starterInstallation(chapter, id);
			const tools = workshopTools(id, chapter.tier);
			const handoff = lessonHandoffs[id];
			expect(tools.length, id).toBeLessThan(toolkit(chapter.tier).length);
			expect(tools, id).toContain(handoff.tool);
			for (const tool of toolkit(chapter.tier)) {
				const node = actual.nodes.find(node => node.tool === tool) ?? install(actual, tool, 280, 390);
				const fields = inspectorSettings(id, chapter.tier, node, actual).editable;
				expect(fields.length, id).toBeLessThanOrEqual(3);
				if (!tools.includes(tool)) expect(fields, id + '/' + tool).toEqual([]);
				if (tool === handoff.tool && handoff.field) expect(fields.map(field => field.key), id).toContain(handoff.field);
				expect(new Set(fields.map(field => field.key)).size, id + '/' + tool).toBe(fields.length);
				for (const field of fields) {
					expect(field.choices.length, id + '/' + field.key).toBeGreaterThan(1);
					expect(field.choices.some(choice => choice.value === field.value), id + '/' + field.key).toBe(true);
				}
			}
		}
	});
	it('shows the rename acknowledgement control only when MongoDB embeds the author', () => {
		const id = 'blog-author-rename';
		const board = starterInstallation(chapterLocation(id)!.chapter, id);
		const mongo = install(board, 'mongo', 360, 380);
		const layout = recipeControl(id, 'layout');
		const copies = recipeControl(id, 'copies');
		const choices = () => inspectorSettings(id, rank(id), mongo, board).editable.find(field => field.key === copies);
		expect(choices()).toBeUndefined();
		change(id, board, mongo, layout, 'MongoDB embedded author');
		expect(choices()?.choices.map(choice => choice.value)).toEqual(['Update copies in background', 'Wait for copies']);
		change(id, board, mongo, copies, 'Wait for copies');
		change(id, board, mongo, layout, 'MongoDB references');
		expect(choices()).toBeUndefined();
		change(id, board, mongo, layout, 'MongoDB embedded author');
		expect(choices()?.value).toBe('Wait for copies');
	});
	for (const { chapter, id } of goals) {
		it(id + ' has a failing starter, a reachable solution, and a meaningful disconnection', () => {
			const board = starterInstallation(chapter, id);
			expect(run(id, board).passed).toBe(false);
			prepare(id, board);
			const passing = run(id, board);
			expect(passing.passed, JSON.stringify(passing)).toBe(true);
			const target = find(board, criticalDestinations[id] ?? 'app');
			board.links = board.links.filter(([, to]) => to !== target.id);
			expect(run(id, board).passed).toBe(false);
		});
		if (lessons[id]) it(id + ' demonstrates a measurable change', () => {
			const values = lessons[id].options.map((_, i) => observe(id, i));
			expect(values.every(Number.isFinite)).toBe(true);
			expect(new Set(values).size).toBeGreaterThan(1);
		});
	}
	it('starts the capacity drill with two wired apps and supports scaling out or up', () => {
		const id = 'survivor-capacity';
		const chapter = chapterLocation(id)!.chapter;
		const earlier = starterInstallation(chapter, 'lose-an-app');
		expect(earlier.nodes.filter(node => node.tool === 'app')).toHaveLength(1);
		expect(find(earlier, 'db').level).toBe(1);

		const board = starterInstallation(chapter, id);
		const apps = board.nodes.filter(node => node.tool === 'app');
		expect(apps.map(app => app.level)).toEqual([1, 1]);
		expect(find(board, 'db').level).toBe(2);
		expect(hasServingSpare(board)).toBe(true);
		expect(run(id, board)).toMatchObject({ passed: false, metrics: { 'Installed lease ($/hr)': 44 } });
		expect(run(id, board).evidence?.[0].issue).toMatch(/Node\.js/);

		const undersized = structuredClone(board);
		change(id, undersized, 'db', capacityField, '1');
		expect(run(id, undersized).evidence?.[0].issue).toMatch(/PostgreSQL queue full/);
		expect(installedMission(id, board).targets).toContainEqual({ metric: 'Installed lease ($/hr)', threshold: 60, maximum: true });
		const wider = structuredClone(board);
		addWiredApp(id, wider);
		expect(run(id, wider)).toMatchObject({
			passed: true,
			metrics: { 'Qualified fault cases (%)': 100, 'Installed lease ($/hr)': 52 },
		});

		for (const app of apps) change(id, board, app, capacityField, '2');
		expect(run(id, board)).toMatchObject({
			passed: true,
			metrics: { 'Qualified fault cases (%)': 100, 'Installed lease ($/hr)': 60 },
		});
		board.links = board.links.filter(([from]) => from !== apps[1].id);
		expect(hasServingSpare(board)).toBe(false);
	});
	it('keeps the same packet design and offered volume when switching demand', () => {
		const id = 'packet-budget';
		const chapter = chapterLocation(id)!.chapter;
		const board = starterInstallation(chapter, id);
		prepare(id, board);
		change(id, board, 'fiber', recipeControl('send-buffer', 'buffer'), '4');
		const paced = run(id, board, 'Paced');
		const sharp = run(id, board);
		expect(paced.metrics['Lease credits']).toBe(sharp.metrics['Lease credits']);
		expect(sharp.metrics['Rejected at adapter']).toBeGreaterThan(paced.metrics['Rejected at adapter']);
	});
	it('links goals by rank and counts passed goals per chapter', () => {
		const data = new Map<string, string>();
		vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
		try {
			const location = chapterLocation('async-receipt')!;
			expect(location.href).toBe('/workshops/junior/upload-intake?workload=async-receipt');
			expect(chapterStatus(location.chapter)).toEqual({ passed: 0, complete: false });
			write(workloadPassKey('buffer-admission'), '1');
			expect(chapterStatus(location.chapter)).toEqual({ passed: 1, complete: false });
		} finally { vi.unstubAllGlobals(); }
	});
});
