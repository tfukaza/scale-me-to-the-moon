import { expect, it } from 'vitest';
import { SimulationRun } from '../runtime';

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
