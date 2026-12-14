import { expect, it } from 'vitest';
import { clusterById } from '../infrastructure';
import { calendarStory } from '../calendar-stories';
import { campaignScripts } from '../campaign-scripts';
import { menuChapters } from '../chapters';
import { guidedScripts } from '../guided-scripts';
import { recaps } from '../recaps';
import { seasonById } from '../seasons';

for (const chapter of [...menuChapters('New Grad'), ...menuChapters('Junior')]) {
	it(chapter.title + ' gives each goal an opening, review and outcome', () => {
		expect(recaps[chapter.id]?.length).toBeGreaterThan(0);
		const planner = seasonById.get(chapter.id);
		for (const [index, id] of chapter.workloads.entries()) {
			const challenge = clusterById.get(chapter.id)?.goals[index];
			if (challenge) {
				expect(challenge.id).toBe(id);
				for (const text of [challenge.lesson, challenge.experiment, challenge.story]) expect(text.length).toBeGreaterThan(0);
				continue;
			}
			if (planner) {
				const story = calendarStory(planner, index)!;
				expect(story.pages.length).toBeGreaterThanOrEqual(3);
				expect(story.experiment.length).toBeGreaterThan(0);
				expect(story.success).toBeTruthy();
				continue;
			}
			const script = chapter.type === 'Campaign' ? campaignScripts[id]! : guidedScripts[id];
			expect(script.opening.length, id).toBeGreaterThanOrEqual(2);
			expect(script.lesson.map(page => page.title), id).toContain(script.opening[0].title);
			expect(script.debrief, id).toBeDefined();
			if (chapter.type === 'Campaign' && index === 0) {
				expect(campaignScripts[id]?.independentOnly, id).not.toBe(true);
				expect(script.objectives.some(o => o.cue.kind === 'measure'), id).toBe(true);
			}
			for (const { code } of [...script.opening, ...script.lesson]) {
				if (!code) continue;
				expect(code.caption.trim()).toBeTruthy();
				expect(code.text).not.toContain('[[');
				expect(code.takeaway.trim()).toBeTruthy();
			}
		}
	});
}
