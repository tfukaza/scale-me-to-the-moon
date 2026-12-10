import { describe, expect, it } from 'vitest';
import { missions } from '../catalog';
import { checkpointRun, initialSettings, measure, resumeRun, score } from '../runtime';

describe('campaign execution and recovery', () => {
	for (const mission of missions) it(mission.id, () => {
		const design = initialSettings(mission);
		const seed = 4919;
		const live = mission.start(design, seed);
		const steps = Math.floor(live.duration / live.interval / 2);
		for (let i = 0; i < steps; i++) live.step();
		const resumed = resumeRun(mission, JSON.stringify(checkpointRun(mission, design, live, seed)))!.run;
		expect(resumed.time).toBe(live.time);
		expect(resumed.snapshot()).toEqual(live.snapshot());
		expect(resumed.evidence()).toEqual(live.evidence());
		while (!live.done) live.step();
		resumed.finish();
		expect(score(mission, resumed)).toEqual(score(mission, live));
		expect(score(mission, resumed)).toEqual(measure(mission, design, seed));
	});
	it('rejects checkpoints for another mission, model, unknown design or invalid clock', () => {
		const mission = missions[0], settings = initialSettings(mission);
		const saved = checkpointRun(mission, settings, mission.start(settings));
		for (const change of [{ mission: 'unknown' }, { elapsed: -1 }, { elapsed: 0.5 }, { version: -1 }, { settings: {} }])
			expect(resumeRun(mission, JSON.stringify({ ...saved, ...change }))).toBeUndefined();
	});
});
