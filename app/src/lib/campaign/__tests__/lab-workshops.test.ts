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

import { addWiredApp, change, find, prepare } from './lab-solutions';
const run = (id: string, board: Installation, variant?: string) => measure(installedMission(id, board, variant), {}, 7143);

const criticalDestinations: Partial<Record<string, Tool>> = {
	'three-tier-blog': 'db', 'firewall-rules': 'app', 'async-receipt': 'worker', 'buffer-admission': 'worker',
	'worker-ack': 'db', 'dead-letters': 'db', 'edge-opening': 'cdn', 'edge-ticket': 'cdn', 'edge-cdn': 'cdn',
};

describe('Lab workshops', () => {
	const labChapters = chapters.filter(chapter => chapter.workloads.some(isLabWorkload));
	const goals = labChapters.flatMap(chapter => chapter.workloads.filter(isLabWorkload).map(id => ({ chapter, id })));
	it('profiles the tools and settings for all 21 goals', () => {
		expect(labChapters).toHaveLength(11);
		expect(goals).toHaveLength(21);
		expect(Object.keys(labProfiles).sort()).toEqual(labChapters.map(c => c.id).filter(id => id !== 'receipts').sort());
		for (const { chapter, id } of goals) {
			const actual = starterInstallation(chapter, id);
			const tools = workshopTools(id, chapter.tier);
			const handoff = lessonHandoffs[id];
			if (chapter.id === 'receipts') expect(tools).toEqual(toolkit(chapter.tier).filter(tool => tool !== 'mongo'));
			else expect(tools.length, id).toBeLessThan(toolkit(chapter.tier).length);
			expect(tools, id).toContain(handoff.tool);
			for (const tool of toolkit(chapter.tier)) {
				const node = actual.nodes.find(node => node.tool === tool) ?? install(actual, tool, 280, 390);
				const fields = inspectorSettings(id, chapter.tier, node, actual).editable;
				expect(fields.length, id).toBeLessThanOrEqual(chapter.id === 'receipts' ? 6 : 4);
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
