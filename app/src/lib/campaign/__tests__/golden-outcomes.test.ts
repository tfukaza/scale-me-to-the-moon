import { describe, expect, it } from 'vitest';
import { Digest, withTraffic } from '../../game/__tests__/digest';
import { allChapterGoals, installedProfiles } from '../installed-profiles';
import { isLabWorkload } from '../lab-profiles';
import { score, type Mission } from '../runtime';
import type { Installation } from '../equipment';
import { starterInstallation } from '../workshop-design';
import { installedMission, installedWorkloadVariant } from '../workshop-run';
import { prepare, solve } from './lab-solutions';

/**
 * Golden outcomes for every chapter goal in every rank, live or hidden. Each run is fingerprinted step by step
 * (metrics, per-cable message counts, queue depths, conditions, journal events), by every packet movement in
 * the order it is recorded, and by its final score. A refactor that changes any outcome, or the moment or order
 * in which anything happens, shows up as a diff in the golden file.
 *
 * A stage of the engine work that is meant to leave numbers alone must leave this file untouched. A stage that
 * moves a level's numbers updates the file with `npx vitest run -u` and bumps that level's grading version.
 */
const seeds = [7143, 4919];

function fingerprint(mission: Mission, seed: number) {
	const digest = new Digest();
	return withTraffic(digest, () => measured(mission, seed, digest));
}
function measured(mission: Mission, seed: number, digest: Digest) {
	const run = mission.start({}, seed);
	while (!run.done) {
		run.step();
		digest.json(run.snapshot());
		const floor = run.floor();
		if (floor) {
			digest.json(floor.flow).json(floor.replyFlow);
			for (const node of floor.board.nodes) digest.num(floor.queue(node)).str(floor.condition(node.id) ?? '');
		}
		digest.json(run.events());
	}
	const result = score(mission, run);
	digest.json(result.evidence).json(run.visuals());
	return { passed: result.passed, metrics: result.metrics, digest: digest.hex() };
}

function outcomesOf(chapter: Parameters<typeof starterInstallation>[0], id: string) {
	const outcomes: Record<string, ReturnType<typeof measured>> = {};
	const boards: [string, Installation][] = [['starter', starterInstallation(chapter, id)]];
	const solved = starterInstallation(chapter, id);
	if (isLabWorkload(id)) prepare(id, solved);
	else solve(id, solved);
	if (JSON.stringify(solved) !== JSON.stringify(boards[0][1])) boards.push(['solved', solved]);
	for (const variant of installedWorkloadVariant(id)?.choices ?? [undefined])
		for (const [name, board] of boards)
			for (const seed of seeds)
				outcomes[[id, variant ?? '-', name, seed].join(' | ')] = fingerprint(installedMission(id, board, variant), seed);
	return outcomes;
}
const golden = (name: string, outcomes: object) =>
	expect(JSON.stringify(outcomes, null, '\t') + '\n').toMatchFileSnapshot('./golden/' + name + '.json');

describe('golden outcomes', () => {
	for (const rank of ['New Grad', 'Junior', 'Senior', 'Staff'] as const) {
		it(rank + ' chapter goals keep their outcomes', async () => {
			const outcomes = {};
			for (const chapter of allChapterGoals) {
				if ((chapter.tier ?? 'New Grad') !== rank) continue;
				for (const id of chapter.workloads) Object.assign(outcomes, outcomesOf(chapter, id));
			}
			await golden(rank.toLowerCase().replace(' ', '-'), outcomes);
		}, 300_000);
	}

	it('levels outside every chapter keep their outcomes', async () => {
		// Retired goals that still run as parts of a combined goal, and the two original web offers.
		const placed = new Set(allChapterGoals.flatMap(chapter => chapter.workloads));
		const outcomes = {};
		for (const [id, { goal }] of installedProfiles) {
			if (placed.has(id)) continue;
			Object.assign(outcomes, outcomesOf({ tier: goal.tier, id, title: goal.title, brief: goal.objective, workloads: [id] }, id));
		}
		await golden('outside-chapters', outcomes);
	}, 300_000);
});
