import { expect, it } from 'vitest';
import { menuChapters } from '../chapters';
import { guidedScripts } from '../guided-scripts';
import { tutorialLabel, tutorialScorecard } from '../tutorial-labels';
import { renderActById } from '../render-acts';

const junior = menuChapters('Junior');
const chapters = [...menuChapters('New Grad').filter(c => c.type === 'Tutorial'), ...junior.slice(0, junior.findIndex(ch => ch.id === 'upload-intake'))];

it.each(chapters.flatMap(ch => ch.workloads))('%s starts and reviews with the same premise and decision', id => {
	const { opening, lesson } = guidedScripts[id];
	expect(lesson.slice(0, opening.length)).toEqual(opening);
	expect(opening[0].paragraphs.join(" ")).toBeTruthy();
	const example = opening.find(p=>p.example)?.example!;
	expect(example.rows.length).toBeGreaterThanOrEqual(2);
	for (const row of example.rows) expect(row).toHaveLength(example.headers.length);
	expect(example.decision).toBeTruthy();
});

it.each(['render-lending', 'render-review'])('%s includes steady demand during the burst', id => {
	const previews = renderActById.get(id)!.classes.find(item => item.id === 'preview')!;
	expect(previews.perSecond + previews.rushes![0].perSecond).toBe(5);
	expect(JSON.stringify(guidedScripts[id].opening)).toMatch(/five previews|adds four more/i);
});

it('translates visible labels independently of option values and metric IDs', () => {
	expect(tutorialLabel('FIFO per key')).toBe('Per-order FIFO');
	expect(tutorialLabel('Requests completed')).toBe('Images calibrated by deadline');
	expect(tutorialLabel('Worker threads')).toBe('Worker threads');
});

it('relabels a resumed scorecard without rewriting the saved metric or grade', () => {
	const row = { id: 'Fresh author rereads', label: 'Fresh author rereads', value: 2 };
	const goal = { ...row, unit: 'count' as const, actual: 2, target: 2, met: true };
	const card = tutorialScorecard({
		scenario: 'workshop:primary-capacity', workload: 'Catalog launch', design: 'test', attempt: 1, version: 1,
		rows: [row], summary: { goals: [goal] },
	});
	expect(card.summary?.goals[0]).toEqual({ ...goal, label: 'Merchants who saw their price updates' });
	expect(card.rows[0].id).toBe(row.id);
	expect(row.label).toBe('Fresh author rereads');
});
