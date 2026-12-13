import { describe, expect, it } from 'vitest';
import { WaveEconomy, featureAt, waves } from '../sandbox-waves';
import type { NetworkTally } from '../sandbox-network';
import { freshState, totals, waveSeconds, type Totals } from '../sandbox-state';

function economy(seed = 7143) {
	const state = freshState(seed), notes: string[] = [];
	const book = new WaveEconomy(state, text => notes.push(text));
	book.begin();
	return { state, notes, book };
}
const finished = (previousReads = 0): NetworkTally =>
	({ reads: 0, shop: 0, fresh: 0, previousReads, previousShop: 0, stale: 0, failed: 0, failedShop: 0 });
const second = (values: Partial<Totals>): Totals => ({ ...totals(), ...values });
/** Plays whole seconds through the economy as the Sandbox does: tally, move the clock, settle on a new wave. */
function play(run: ReturnType<typeof economy>, seconds: number, each: (time: number) => Partial<Totals>) {
	for (let i = 0; i < seconds; i++) {
		const feature = run.book.feature;
		run.book.tally(second(each(run.state.time)), finished(), 0, 0);
		run.state.time++;
		if (run.book.phase === 0) run.book.settle(feature);
	}
}

describe('WaveEconomy', () => {
	it('tours every workload in each six waves, in an order of its own after the first tour', () => {
		for (const seed of [1, 7143, 99]) for (let tour = 0; tour < 4; tour++) {
			const features = Array.from({ length: waves.length }, (_, i) => featureAt(tour * waves.length + i, seed));
			expect([...features].sort()).toEqual([0, 1, 2, 3, 4, 5]);
		}
		expect(Array.from({ length: 6 }, (_, i) => featureAt(i, 5))).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it('keeps the totals of the wave under way and of the whole run, second by second', () => {
		const run = economy();
		play(run, 3, time => ({ web: 10, served: 8 + time }));
		expect(run.state.since).toMatchObject({ web: 30, served: 27 });
		expect(run.state.total).toMatchObject({ web: 30, served: 27 });
		expect(run.state).toMatchObject({ lastWeb: 10, lastServed: 10, trend: [8, 9, 10] });
		expect(run.notes).toEqual(['Wave 1 · ' + waves[0].name]);
	});

	it('puts a finished wave on record and starts the next one from nothing', () => {
		const run = economy();
		play(run, waveSeconds - 1, () => ({ web: 10, served: 10 }));
		expect(run.state.recent).toEqual([]);
		expect(run.state.lastWave).toBeNull();
		run.book.tally(second({ web: 10, served: 10 }), finished(), 0, 7);
		expect(run.state.recent[0]).toMatchObject({ wave: 1, name: waves[0].name, served: 600, reads: 600, backlog: 7 });
		run.state.time++;
		run.book.settle(0);
		expect(run.state.lastWave).toMatchObject({ wave: 1, workload: waves[0].name, seed: 7143, outcomes: { web: 600, served: 600 } });
		expect(run.state.since).toEqual(totals());
		expect(run.state.total).toMatchObject({ web: 600, served: 600 });
		expect(run.book).toMatchObject({ wave: 1, phase: 0 });
		expect(run.notes.at(-1)).toBe('Wave 2 · ' + run.book.current.name);
	});

	it('grows the audience from the wave after the first one that served anyone', () => {
		const idle = economy(), serving = economy();
		play(idle, 2 * waveSeconds, () => ({ web: 10 }));
		play(serving, 2 * waveSeconds, () => ({ web: 10, served: 10 }));
		expect(idle.state.growthFromWave).toBeNull();
		expect(idle.state.product.users).toBe(freshState(7143).product.users);
		expect(serving.state.growthFromWave).toBe(1);
		// The first wave only opens the door: growth is counted from the wave after it.
		const afterOne = economy();
		play(afterOne, waveSeconds, () => ({ web: 10, served: 10 }));
		expect(afterOne.state.product.users).toBe(freshState(7143).product.users);
		expect(serving.state.product.users).not.toBe(afterOne.state.product.users);
	});

	it('credits a late reply to the wave it was asked in', () => {
		const run = economy();
		play(run, waveSeconds, () => ({ web: 10, served: 9 }));
		expect(run.state.recent[0]).toMatchObject({ wave: 1, lateReads: 0 });
		// The first second of wave 2 delivers three replies to visitors of wave 1.
		run.book.tally(second({ web: 10, served: 12 }), finished(3), 0, 0);
		expect(run.state.since.served).toBe(9);
		expect(run.state.total.served).toBe(60 * 9 + 12);
		expect(run.state.recent[0].lateReads).toBe(3);
	});

	it('keeps the trend to the last minute and the record to the last eight waves', () => {
		const run = economy();
		play(run, 10 * waveSeconds + 5, time => ({ web: 1, served: time % 7 }));
		expect(run.state.trend).toHaveLength(60);
		expect(run.state.recent).toHaveLength(8);
		expect(run.state.recent.map(r => r.wave)).toEqual([10, 9, 8, 7, 6, 5, 4, 3]);
	});
});
