import { describe, expect, it } from 'vitest';
import { allChapterGoals, installedProfiles } from '../installed-profiles';
import { score } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission, installedWorkloadVariant } from '../workshop-run';

describe('installed simulation profiles', () => {
	for (const chapter of allChapterGoals) {
		for (const id of chapter.workloads) {
			it(id + ' replays metrics and evidence at the save boundary', () => {
				expect(installedProfiles.get(id)?.goal.tier).toBe(chapter.tier ?? 'New Grad');
				const board = starterInstallation(chapter, id);
				const choices = installedWorkloadVariant(id)?.choices ?? [undefined];
				for (const choice of choices) {
					const mission = installedMission(id, board, choice);
					const seed = 4919;
					const live = mission.start({}, seed);
					const elapsed = Math.floor(live.duration / live.interval / 2) * live.interval;
					live.advanceTo(elapsed);
					// A saved run is its design, seed and elapsed time: replaying to that time restores it.
					const resumed = mission.start({}, seed);
					resumed.advanceTo(elapsed);
					expect(resumed.snapshot()).toEqual(live.snapshot());
					expect(resumed.evidence()).toEqual(live.evidence());
					expect(resumed.visuals()).toEqual(live.visuals());
					while (!live.done) live.step();
					resumed.finish();
					expect(score(mission, resumed)).toEqual(score(mission, live));
				}
			});
		}
	}

});
