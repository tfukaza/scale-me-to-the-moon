import { describe, expect, it } from 'vitest';
import { findChapter } from '../chapters';
import type { Installation } from '../equipment';
import { lanes, lendToFinals, lendToPreviews, previewNode, quickLane } from '../render-designs';
import { finalMs, previewMs, renderMetrics as m } from '../render-acts';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

const chapter = findChapter('render-farm')!;
const starter = (id: string) => starterInstallation(chapter, id);
const run = (id: string, board: Installation, seed = 7143) => measure(installedMission(id, board), {}, seed);
const renders = (b: Installation) => b.nodes.filter(n => n.tool === 'render');
/** Moves the second final node onto the preview lane: two quick nodes, one final node. */
function twoQuickNodes(b: Installation) {
	const { finals, previews } = lanes(b);
	const node = renders(b)[1];
	b.links = b.links.filter(([from, to]) => !(from === finals.id && to === node.id));
	if (!b.links.some(([from, to]) => from === previews.id && to === node.id)) b.links.push([previews.id, node.id, 'wire-moved']);
}
/** Applies `designs` to goal `id`'s starting floor and measures it on both graded seeds. */
function outcome(id: string, ...designs: ((b: Installation) => unknown)[]) {
	const board = starter(id);
	for (const design of designs) design(board);
	const [a, b] = [run(id, board, 7143), run(id, board, 4919)];
	expect(b.passed, id + ' passes the same on both seeds').toBe(a.passed);
	return a;
}

describe('Shared render farm', () => {
	it('starts from one shared queue feeding three render nodes', () => {
		const board = starter('render-lane');
		expect(board.nodes.filter(n => n.tool === 'queue')).toHaveLength(1);
		expect(renders(board)).toHaveLength(3);
	});

	it('answers a preview only after a node has rendered it, and a final at once with a receipt', () => {
		const result = run('render-lane', starter('render-lane'));
		// Every preview takes at least a render; finals hold the shared nodes, so some previews wait for one to end.
		expect(result.metrics[m.previewP95]).toBeGreaterThanOrEqual(previewMs / 1000);
		expect(result.metrics[m.lastFinal]).toBeGreaterThanOrEqual(2 * finalMs / 1000);
	});

	it('goal 1: previews wait behind finals on a shared queue; a quick lane or a fourth node fixes it', () => {
		expect(outcome('render-lane')).toMatchObject({ passed: false, metrics: { [m.previewsOnTime]: 83.3, [m.finalsLate]: 0 } });
		expect(outcome('render-lane', quickLane)).toMatchObject({ passed: true, metrics: { [m.previewsOnTime]: 100, [m.lease]: 29 } });
		expect(outcome('render-lane', quickLane, previewNode)).toMatchObject({ passed: true, metrics: { [m.lease]: 35 } });
		// A quick node that lends to finals is held by one when previews arrive.
		expect(outcome('render-lane', quickLane, lendToFinals).passed).toBe(false);
	});

	it('goal 2: only lending toward the short jobs absorbs the review rush for free', () => {
		expect(outcome('render-lending')).toMatchObject({ passed: false, metrics: { [m.previewsOnTime]: 50 } });
		expect(outcome('render-lending', lendToPreviews)).toMatchObject({ passed: true, metrics: { [m.previewsOnTime]: 100, [m.lease]: 29 } });
		expect(outcome('render-lending', lendToFinals).passed).toBe(false);
		expect(outcome('render-lending', previewNode)).toMatchObject({ passed: true, metrics: { [m.lease]: 35 } });
		// Reserving a second quick node starves the finals instead.
		expect(outcome('render-lending', twoQuickNodes)).toMatchObject({ passed: false, metrics: { [m.previewsOnTime]: 100, [m.finalsLate]: 1 } });
	});

	it('goal 3: busy final nodes cannot lend, so previews need capacity of their own', () => {
		expect(outcome('render-review')).toMatchObject({ passed: false, metrics: { [m.finalsLate]: 0 } });
		expect(outcome('render-review', previewNode)).toMatchObject({ passed: true, metrics: { [m.lease]: 35 } });
		expect(outcome('render-review', b => { renders(b)[2].level = 2; })).toMatchObject({ passed: true, metrics: { [m.lease]: 35 } });
		expect(outcome('render-review', twoQuickNodes)).toMatchObject({ passed: false, metrics: { [m.finalsLate]: 1 } });
		// Two extra nodes would also pass, but over budget.
		expect(outcome('render-review', previewNode, previewNode)).toMatchObject({ passed: false, metrics: { [m.lease]: 41 } });
	});
});
