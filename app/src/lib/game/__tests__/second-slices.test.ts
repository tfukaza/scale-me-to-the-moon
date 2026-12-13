import { describe, expect, it } from 'vitest';
import { SecondSlices, type SecondModel } from '../second-slices';

/** Logs each call so slicing can be compared with whole seconds. */
function model() {
	const log: string[] = [];
	let now = 0;
	const events = [120, 480, 999, 1000, 1500, 2600];
	const m: SecondModel & { log: string[] } = {
		log,
		now: () => now,
		open: s => log.push('open ' + s),
		advanceBefore(until) {
			for (const e of events) if (e >= now && e < until) log.push('event ' + e);
			now = until;
		},
		close: s => log.push('close ' + s),
	};
	return m;
}

describe('SecondSlices', () => {
	it('runs the same events in the same order in 50 ms slices as in whole seconds', () => {
		const whole = model(), sliced = model();
		new SecondSlices(whole).advanceTo(3000);
		const slices = new SecondSlices(sliced);
		for (let t = 50; t <= 3000; t += 50) slices.advanceTo(t);
		expect(sliced.log).toEqual(whole.log);
	});

	it('opens a second once, closes it only at its boundary and reports seconds closed', () => {
		const m = model(), slices = new SecondSlices(m);
		expect(slices.advanceTo(400)).toBe(0);
		expect(slices.settled).toBe(false);
		expect(slices.advanceTo(2200)).toBe(2);
		expect(m.log.filter(l => l.startsWith('open'))).toEqual(['open 0', 'open 1', 'open 2']);
		expect(slices.settle()).toBe(1);
		expect(slices.settled).toBe(true);
		expect(m.now()).toBe(3000);
	});

	it('forgets an open second on reset', () => {
		const m = model(), slices = new SecondSlices(m);
		slices.advanceTo(300);
		slices.reset();
		expect(slices.settled).toBe(true);
	});
});
