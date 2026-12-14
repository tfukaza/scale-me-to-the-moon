import { expect, it } from 'vitest';
import { campaignScripts } from '../campaign-scripts';
import { chapterLocation } from '../chapters';
import { currentObjectiveIndex, guidedScripts, type GuideContext } from '../guided-scripts';
import { node, policy } from '../lesson-design';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

const surge = 'blog-schema-design';
const correction = 'blog-author-rename';

function play(id: string) {
	const { chapter } = chapterLocation(id)!;
	const board = starterInstallation(chapter, id);
	const script = guidedScripts[id] ?? campaignScripts[id];
	const context: GuideContext = { board, passed: false, looked: true, metrics: {} };
	const step = () => script.objectives[currentObjectiveIndex(script, context)]?.id;
	function run() {
		const { passed, metrics } = measure(installedMission(id, board), {}, 7143);
		Object.assign(context, { passed, metrics, measured: structuredClone(board) });
		return metrics;
	}
	return { board, context, step, run };
}

it('connects the import recap to the measured read cost and the indexed benchmark', () => {
	const id = 'three-tier-blog';
	const { board, context, run } = play(id);
	const baseline = run();
	policy(board, id, 'db', 'index', 'No author index');
	const result = run();
	expect(context.passed).toBe(true);
	const recap = guidedScripts[id].debrief?.(context);
	expect(recap).toContain(baseline['Slowest completed publish (ms)'] + ' ms');
	expect(recap).toContain(result['Slowest completed publish (ms)'] + ' ms');
	expect(recap).toContain(result['Author pages records examined per reply'] + ' posts');
	expect(result['Author pages records examined per reply']).toBeGreaterThan(baseline['Author pages records examined per reply']);
});

it('compares indexed layouts on the same rush before copying names', () => {
	const { board, context, step, run } = play(surge);
	expect(step()).toBe('baseline');
	run();
	expect(step()).toBe('index');
	policy(board, surge, 'db', 'index', 'Index newest posts by author');
	expect(step()).toBe('indexed');
	const join = run();
	expect(step()).toBe('byline');
	context.answers = { byline: 1 };
	expect(join['Post pages records examined per reply']).toBe(2);
	expect(step()).toBe('embed');
	policy(board, surge, 'db', 'layout', 'Copy author name');
	expect(step()).toBe('rush');
	expect(run()['Post pages records examined per reply']).toBe(1);
	expect(context.passed).toBe(true);
	expect(step()).toBeUndefined();
});

it('hands off after the slow acknowledgement and accepts an independent SQL solution', () => {
	const { board, context, step, run } = play(correction);
	expect(run()['Author pages records examined per reply']).toBeGreaterThan(100);
	expect(step()).toBe('experiment');
	policy(board, surge, 'db','index','Index newest posts by author');
	expect(step()).toBe('compare');
	expect(run()['Stale post pages']).toBeGreaterThan(0);
	policy(board, correction, 'db', 'copies', 'Wait for copies');
	expect(run()['Rename acknowledgement (ms)']).toBeGreaterThan(200);
	expect(step()).toBeUndefined();
	expect(context.passed).toBe(false);
	policy(board, surge, 'db','layout','PostgreSQL tables');
	expect(run()['Writes per rename']).toBe(1);
	expect(context.passed).toBe(true);
});

it('does not point an independent player at a hidden copy policy', () => {
	const { board, step, run } = play(correction);
	run();
	policy(board, surge, 'db', 'layout', 'PostgreSQL tables');
	expect(step()).toBeUndefined();
});
