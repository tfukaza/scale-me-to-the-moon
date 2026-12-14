import { playLive } from './play-live';
import { describe, expect, it } from 'vitest';
import { chapters } from '../chapters';
import { designFor } from '../data-designs';
import { inspectorSettings, setInspectorField } from '../inspector-profiles';
import { installedMission } from '../workshop-run';
import { starterInstallation } from '../workshop-design';
import { measure } from '../runtime';
import { attach, install } from '../equipment';
import { campaignScripts } from '../campaign-scripts';
import { guidedScripts } from '../guided-scripts';
import { recaps } from '../recaps';

describe('database progression', () => {
	for (const chapter of chapters.filter(c => designFor.has(c.workloads[0]))) {
		it(chapter.title + ' can be completed in sequence with available controls', () => {
			let board = starterInstallation(chapter, chapter.workloads[0]);
			expect(recaps[chapter.id]?.length).toBeGreaterThan(0);
			for (const id of chapter.workloads) {
				if (chapter.separateBoards) board = starterInstallation(chapter,id);
				const script = chapter.type === 'Tutorial' ? guidedScripts[id] : campaignScripts[id];
				expect(script?.opening.length, id).toBeGreaterThan(1);
				const goal = () => installedMission(id, board);
				const original = measure(goal(), {}, 7143);
				expect(original.passed, id).toBe(false);
				const solution = structuredClone(board);
				designFor.get(id)!.solve(id, solution);
				for (const target of solution.nodes) {
					const node = board.nodes.find(n => n.id === target.id) ?? install(board, target.tool, target.x, target.y);
					for (const [key, value] of Object.entries(target.settings)) {
						if (node.settings[key] === value) continue;
						const field = inspectorSettings(id, chapter.tier, node, board).editable.find(f => f.key === key);
						expect(field, id + '/' + key).toBeDefined();
						expect(setInspectorField(node, field!, value)).toBe(true);
					}
				}
				for (const [from, to] of solution.links)
					attach(board, board.nodes.find(n => n.id === from)!, board.nodes.find(n => n.id === to)!);
				const run = goal().start({}, 7143);
				expect(run.planned?.length, id).toBeGreaterThan(0);
				for (const event of run.planned ?? [])
					expect(event.at, id).toBeLessThan(run.duration / 1000);
				for (const seed of [7143, 4919]) {
					const result = goal().mode === "live" ? playLive(id,board,seed) : measure(goal(), {}, seed);
					expect(result.passed, id + JSON.stringify(result.metrics)).toBe(true);
					expect(result.evidence?.length, id).toBeGreaterThan(0);
				}
			}
		});
	}
});

it.each(['PostgreSQL · Composite', 'DynamoDB · Composite'])('accepts %s for the planned shortlist and explains the measured path', lookup => {
	const chapter = chapters.find(c => c.id === 'unexpected-query')!;
	const id = 'daily-filter';
	const board = starterInstallation(chapter, id);
	const app = board.nodes.find(n => n.tool === 'app')!;
	const field = inspectorSettings(id, chapter.tier, app, board).editable.find(f => f.key === 'lookup')!;
	expect(setInspectorField(app, field, lookup)).toBe(true);
	const result = measure(installedMission(id, board), {}, 7143);
	expect(result.passed).toBe(true);
	expect(result.metrics).toMatchObject({ 'Index entries read': 10, 'Records fetched': 10, 'Indexes maintained': 3 });
	const context = { board, looked: true, passed: false, metrics: result.metrics };
	expect(guidedScripts[id].objectives.find(step => step.id === 'lookup')!.done(context)).toBe(true);
	expect(guidedScripts[id].debrief?.({ ...context, passed: true })).toContain(lookup);
	expect(measure(installedMission('new-filter', board), {}, 7143).passed).toBe(false);
});
