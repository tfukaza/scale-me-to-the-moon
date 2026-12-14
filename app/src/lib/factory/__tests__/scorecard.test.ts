import { describe, expect, it } from 'vitest';
import { countMetric, histogramMetrics, readScorecards, recordScorecard, recordTiming, timingMetrics, type Scorecard, type TimingHistogram } from '../scorecard';

function localScores() {
	const values = new Map<string, string>();
	return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe('scenario scorecards', () => {
	it('shows the current acknowledgement title for previously saved attempts', () => {
		const storage = localScores();
		const scenario = 'workshop:idempotent-writes';
		recordScorecard({ scenario, workload: 'Lost receipt', design: 'starter', rows: [] }, storage);
		expect(readScorecards(scenario, undefined, storage)).toMatchObject([
			{ workload: 'Lost acknowledgement', attempt: 1, design: 'starter' },
		]);
	});

	it('retains five attempts per stage with independent versions and immutable snapshots', () => {
		const storage = localScores();
		const row = { id: 'cost', label: 'Lease', value: 10 };
		const first: Scorecard = { scenario: 'example', stage: '1', workload: 'seed 7143', design: 'One app', rows: [row] };
		recordScorecard(first, storage);
		recordScorecard({ ...first, version: 2 }, storage);
		row.value = 20;
		expect(readScorecards('example', '1', storage)).toMatchObject([
			{ attempt: 2, version: 2, rows: [{ value: 10 }] },
			{ attempt: 1, version: 1, rows: [{ value: 10 }] },
		]);
		for (let step = 0; step < 6; step++) recordScorecard(first, storage);
		recordScorecard({ ...first, stage: '2' }, storage);
		expect(readScorecards('example', '1', storage).map(card => card.attempt)).toEqual([8, 7, 6, 5, 4]);
		expect(readScorecards('example', '2', storage).map(card => card.attempt)).toEqual([1]);
	});

	it('describes empty samples separately from observed zero and calculates percentiles over delivered work', () => {
		expect(countMetric('uptime', 'Uptime', 0, 0).value).toBeNull();
		expect(countMetric('uptime', 'Uptime', 0, 5).value).toBe('0 / 5 · 0%');
		const histogram: TimingHistogram = {};
		expect(histogramMetrics(histogram).map(row => row.value)).toEqual([null, null]);
		const responseTimes = [55, 12, 75, 17, 150];
		for (const elapsed of responseTimes) recordTiming(histogram, elapsed);
		expect(timingMetrics(responseTimes)).toEqual(histogramMetrics(histogram));
		expect(histogramMetrics(histogram).map(row => row.value)).toEqual([55, 150]);
	});
});

it('starts a fresh campaign while preserving sandbox and city score history', () => {
	const storage = localScores();
	const card = { attempt:1, workload:'before workshops', design:'old board', rows:[] };
	const old = Object.fromEntries(['video','Sandbox','everything'].map(scenario =>
		[JSON.stringify([scenario,'stage']),[{...card,scenario}]]));
	storage.setItem('moon-scorecards-v1',JSON.stringify(old));
	expect(readScorecards('video','stage',storage)).toHaveLength(0);
	for (const world of ['Sandbox','everything']) expect(readScorecards(world,'stage',storage)).toHaveLength(1);
	recordScorecard({scenario:'video',stage:'stage',workload:'new',design:'fresh',rows:[]},storage);
	expect(readScorecards('video','stage',storage).map(c => c.attempt)).toEqual([1]);
	expect(readScorecards('everything','stage',storage)[0].design).toBe('old board');
});
