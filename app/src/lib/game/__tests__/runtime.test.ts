import { expect, it } from 'vitest';
import { IntervalSystems, SimulationRun } from '../runtime';

it('restores a world at its saved time and settles installed systems in order', () => {
	const state = { time: 41 };
	const engine = new IntervalSystems(1000, state);
	const observations: number[] = [];
	engine.install(time => observations.push(time));
	engine.install(time => observations.push(time + 10));
	engine.install(time => observations.push(time), 'end');
	engine.advance(1);
	expect(observations).toEqual([41,51,42]);
	expect(state.time).toBe(42);
});

it('plays timed actions and scores identically in one step, chunks, or fast forward', () => {
	function session() {
		let capacity = 1, served = 0;
		return new SimulationRun({step() { served += capacity; }, apply(n: number) { capacity = n; },
			metrics: () => ({served})},1000,3000,[{at:1000,action:4}]);
	}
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
