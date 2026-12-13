import { describe, expect, it } from 'vitest';
import { allChapterGoals } from '../installed-profiles';
import { starterInstallation } from '../workshop-design';
import { carryOn, installedMission } from '../workshop-run';
import { isLabWorkload } from '../lab-profiles';
import { prepare, solve } from './lab-solutions';

const chapterOf = (id: string) => allChapterGoals.find(chapter => chapter.workloads.includes(id))!;
function boards(id: string) {
	const starter = starterInstallation(chapterOf(id), id), edited = starterInstallation(chapterOf(id), id);
	if (isLabWorkload(id)) prepare(id, edited);
	else solve(id, edited);
	return { starter, edited };
}
const reading = (run: ReturnType<ReturnType<typeof installedMission>['start']>) => {
	const floor = run.floor();
	return JSON.stringify([run.time, run.snapshot(), floor && [...floor.flow], floor?.board.nodes.map(node => floor.queue(node))]);
};

describe('an edit on a playing floor', () => {
	it('carries on from the moment the floor was showing, as the edited design', () => {
		const { starter, edited } = boards('network-bandwidth');
		const playing = installedMission('network-bandwidth', starter).start({}, 7143);
		playing.advanceTo(1500);
		// The playhead trails the run by part of an interval.
		const next = carryOn(installedMission('network-bandwidth', edited), playing, 1480);
		expect(next.time).toBe(1500);
		// It is the edited design's own run at that moment: nothing of the old design is left in it.
		const fresh = installedMission('network-bandwidth', edited).start({}, 7143);
		fresh.advanceTo(1500);
		expect(reading(next)).toBe(reading(fresh));
		expect(reading(next)).not.toBe(reading(playing));
		// And it plays on exactly as that run would.
		next.advanceTo(4000);
		fresh.advanceTo(4000);
		expect(reading(next)).toBe(reading(fresh));
	});

	it('covers the playhead in whole intervals', () => {
		const { starter } = boards('network-bandwidth');
		const playing = installedMission('network-bandwidth', starter).start({}, 7143);
		playing.advanceTo(1000);
		expect(carryOn(installedMission('network-bandwidth', starter), playing, 901).time).toBe(950);
		expect(carryOn(installedMission('network-bandwidth', starter), playing, 950).time).toBe(950);
		// The floor never shows more than the old run had reached.
		expect(carryOn(installedMission('network-bandwidth', starter), playing, 5000).time).toBe(1000);
		expect(carryOn(installedMission('network-bandwidth', starter), playing, 0).time).toBe(0);
	});

	it('starts over once the floor has shown the end of its run, and on a first run', () => {
		const { starter, edited } = boards('network-bandwidth');
		const playing = installedMission('network-bandwidth', starter).start({}, 7143);
		playing.finish();
		expect(carryOn(installedMission('network-bandwidth', edited), playing, playing.time).time).toBe(0);
		expect(carryOn(installedMission('network-bandwidth', edited), undefined, 700).time).toBe(0);
	});

	it('works on every goal, at any moment of its run', () => {
		for (const chapter of allChapterGoals) for (const id of chapter.workloads) {
			const board = starterInstallation(chapter, id);
			const playing = installedMission(id, board).start({}, 7143);
			const at = Math.floor(playing.duration / playing.interval * 0.61) * playing.interval;
			playing.advanceTo(at);
			const next = carryOn(installedMission(id, board), playing, at - playing.interval / 3);
			expect(next.time, id).toBe(at);
			// The same design carried on is the same run.
			expect(JSON.stringify(next.snapshot()), id).toBe(JSON.stringify(playing.snapshot()));
		}
	}, 120_000);
});
