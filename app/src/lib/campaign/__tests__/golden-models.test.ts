import { expect, it } from 'vitest';
import { Digest, withTraffic } from '../../game/__tests__/digest';
import { score, type Mission, type Settings } from '../runtime';
import { modelMissions } from './model-run';

/**
 * Golden outcomes for every recipe's model across its policy choices: which designs pass, which fail, and a
 * fingerprint of each run. Chapter goals are fingerprinted on real floors in `golden-outcomes.test.ts`; this
 * matrix adds the designs no starter or solved floor reaches, including the ranks that are not released yet.
 *
 * When a stage of the engine work moves a model's numbers, its fingerprints here change but its pass and fail
 * columns must not, unless the stage says why.
 */
const most = 48;

/** Every combination of the recipe's policy choices, thinned evenly when there are more than `most`. */
function designs(mission: Mission): Settings[] {
	let all: Settings[] = [{}];
	for (const dial of mission.dials) all = all.flatMap(design => dial.choices.map(choice => ({ ...design, [dial.key]: choice })));
	if (all.length <= most) return all;
	const stride = all.length / most;
	return Array.from({ length: most }, (_, i) => all[Math.floor(i * stride)]);
}

function fingerprint(mission: Mission, design: Settings) {
	const digest = new Digest();
	return withTraffic(digest, () => {
		const run = mission.start(design, 7143);
		while (!run.done) {
			run.step();
			digest.json(run.snapshot());
		}
		const result = score(mission, run);
		return (result.passed ? 'pass ' : 'fail ') + digest.json(result.evidence).hex();
	});
}

it('keeps every model outcome across its policy choices', async () => {
	const outcomes: Record<string, Record<string, string>> = {};
	for (const mission of modelMissions) {
		const row: Record<string, string> = {};
		for (const design of designs(mission))
			row[mission.dials.map(dial => design[dial.key]).join(' · ') || '-'] = fingerprint(mission, design);
		outcomes[mission.id] = row;
	}
	await expect(JSON.stringify(outcomes, null, '\t') + '\n').toMatchFileSnapshot('./golden/models.json');
}, 600_000);
