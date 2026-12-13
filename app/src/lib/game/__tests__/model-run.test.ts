import { describe, expect, it } from 'vitest';
import { byInterval, ModelRun, type PlayableModel } from '../model-run';

/** A counter that serves `capacity` each second it is asked to play. */
function counter() {
	let capacity = 1, served = 0, reached = 0;
	const calls: number[] = [];
	const model: PlayableModel = {
		advanceTo(ms) {
			calls.push(ms);
			for (; reached < ms; reached += 1000) served += capacity;
		},
		apply(action) { capacity = Number(action); },
		metrics: () => ({ served }),
	};
	return { model, calls };
}

describe('ModelRun', () => {
	it('plays timed actions and scores identically in one step, chunks, or fast forward', () => {
		const session = () => new ModelRun(counter().model, 1000, 3000, [{ at: 1000, action: '4' }]);
		const replay = session();
		replay.step();
		expect(replay.snapshot().served).toBe(1);
		replay.finish();
		const headless = session();
		headless.finish();
		headless.step();
		expect(replay.snapshot()).toEqual(headless.snapshot());
		expect(headless.snapshot().served).toBe(9);
	});

	it('asks the model to advance once per interval and keeps no clock but how far it asked', () => {
		const { model, calls } = counter();
		const run = new ModelRun(model, 500, 2000);
		expect(run.time).toBe(0);
		run.advanceTo(1500);
		expect(calls).toEqual([500, 1000, 1500]);
		expect(run.time).toBe(1500);
		expect(run.done).toBe(false);
		run.finish();
		expect(run.done).toBe(true);
		run.step();
		expect(calls).toEqual([500, 1000, 1500, 2000]);
	});

	it('applies an action before anything else at its moment, in the order the scenario lists them', () => {
		const seen: string[] = [];
		const run = new ModelRun({
			advanceTo(ms) { seen.push('to ' + ms); },
			apply(action) { seen.push(action); },
			metrics: () => ({}),
		}, 1000, 3000, [{ at: 2000, action: 'late' }, { at: 0, action: 'first' }, { at: 0, action: 'second' }]);
		run.finish();
		expect(seen).toEqual(['first', 'second', 'to 1000', 'to 2000', 'late', 'to 3000']);
	});

	it('passes over timed actions when the model takes none', () => {
		const run = new ModelRun({ advanceTo() {}, metrics: () => ({ played: 1 }) }, 1000, 3000, [{ at: 1000, action: 'cut' }]);
		run.finish();
		expect(run.done).toBe(true);
		expect(run.snapshot()).toEqual({ played: 1 });
	});

	it('refuses a time between intervals, behind the clock or past the end, and an action off the clock', () => {
		const run = new ModelRun(counter().model, 1000, 3000);
		run.advanceTo(2000);
		expect(() => run.advanceTo(2500)).toThrow(RangeError);
		expect(() => run.advanceTo(1000)).toThrow(RangeError);
		expect(() => run.advanceTo(4000)).toThrow(RangeError);
		expect(() => new ModelRun(counter().model, 1000, 2500)).toThrow('Invalid simulation interval');
		expect(() => new ModelRun(counter().model, 1000, 3000, [{ at: 3000, action: 'x' }])).toThrow('Event outside the simulation clock');
		expect(() => new ModelRun(counter().model, 1000, 3000, [{ at: 500, action: 'x' }])).toThrow('Event outside the simulation clock');
	});

	it('takes its pace from the plan, then from the model, then from the interval', () => {
		const model = counter().model;
		expect(new ModelRun(model, 1000, 3000).pace).toBe(4);
		expect(new ModelRun(model, 1000, 3000).speeds).toEqual([1, 2, 4]);
		const timed = { ...model, timing: { pace: 1 / 64, speeds: [1, 64] } };
		expect(new ModelRun(timed, 50, 3000).pace).toBe(1 / 64);
		expect(new ModelRun(timed, 50, 3000).speeds).toEqual([1, 64]);
		expect(new ModelRun(timed, 50, 3000, [], 2, [1, 8]).pace).toBe(2);
		expect(new ModelRun(timed, 50, 3000, [], 2, [1, 8]).speeds).toEqual([1, 8]);
	});
});

describe('byInterval', () => {
	it('plays each interval once, as soon as the run goes beyond its start', () => {
		const played: number[] = [];
		const advanceTo = byInterval(250, time => { played.push(time); });
		advanceTo(0);
		expect(played).toEqual([]);
		advanceTo(250);
		expect(played).toEqual([0]);
		advanceTo(250);
		advanceTo(1000);
		expect(played).toEqual([0, 250, 500, 750]);
		// A time inside an interval plays that interval whole.
		advanceTo(1100);
		expect(played).toEqual([0, 250, 500, 750, 1000]);
	});
});
