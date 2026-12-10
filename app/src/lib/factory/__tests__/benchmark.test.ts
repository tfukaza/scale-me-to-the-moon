import { describe, expect, it } from 'vitest';
import { AccessSession } from '../access-session';
import { accessScenarios } from '../access-scenarios';
import { measureAccess, measureField, measureOpening } from '../benchmark';
import { starterPipeline } from '../clickstream';
import { FieldSession } from '../field-db/session';
import { databaseScenarios } from '../field-db/scenarios';
import { measurePipeline } from '../stress';
import { benchmarkFactory, surgeSummary } from '../surge-summary';
import { offers, publishingStarter } from '../topology';
import { RenderFarm } from '../video';

describe('live benchmark readings', () => {
	it('samples the real surge as traffic changes and finishes at the recorded score', () => {
		const board = publishingStarter(false);
		const trial = benchmarkFactory(board, offers[0], 7143);
		let step = trial.next();
		const rates: number[] = [];
		let final = step.done ? undefined : step.value.frame;
		while (!step.done) {
			final = step.value.frame;
			const actual = final.goals[0].actual;
			if (actual !== null) rates.push(actual);
			step = trial.next();
		}
		expect(rates.some((rate, i) => i && rate < rates[i - 1])).toBe(true);
		const { forecast, qualification } = step.value;
		expect(final?.goals).toEqual(surgeSummary(forecast.result, offers[0], forecast.cost, qualification).goals);
		expect(final?.elapsed).toBe(30);
	});

	it('keeps close-only checks pending and uses the played outcome when the wave ends', () => {
		const db = new FieldSession(databaseScenarios[0]);
		const wave = [...measureField(db)];
		expect(wave[0].goals.find(g => g.id === 'records')?.actual).toBeNull();
		expect(wave.at(-1)?.goals.every(g => g.met)).toBe(db.snapshot().passed);
		const access = new AccessSession(accessScenarios[0]);
		const frames = [...measureAccess(access)];
		expect(frames[0].goals.find(g => g.id === 'policy')?.actual).toBeNull();
		expect(frames.at(-1)?.goals.find(g => g.id === 'policy')?.actual).toBe(access.snapshot().qualification?.correct);
	});

	it('shows partial preview counts before the same six-second opening', () => {
		const frames = [...measureOpening(new RenderFarm(2, 'Previews first'))];
		expect(frames.some(frame => frame.goals[0].actual === 4)).toBe(true);
		expect(frames.at(-1)).toMatchObject({ elapsed: 6, goals: [{ actual: 8, met: true }, { id: 'lease', actual: 16, target: 24, met: true }] });
	});

	it('grades all click profiles using the lowest observed rate for each promise', () => {
		const trial = measurePipeline(starterPipeline(), 7143);
		let sample = trial.next();
		let last = sample.done ? undefined : sample.value;
		while (!sample.done) { last = sample.value; sample = trial.next(); }
		const rows = sample.value;
		expect(last?.goals.map(g => g.actual)).toEqual([
			Math.min(...rows.map(row => 100 * row.redirects / row.offered)),
			Math.min(...rows.map(row => 100 * row.counted / row.offered)),
			20, rows.filter(row => row.passed).length,
		]);
	});
});
