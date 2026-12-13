import { describe, expect, it } from 'vitest';
import { Wakes } from '../wakes';

describe('Wakes', () => {
	it('asks for one round per moment however often that moment is named', () => {
		const scheduled: number[] = [];
		const wakes = new Wakes(at => scheduled.push(at));
		wakes.at(1000);
		wakes.at(1000);
		wakes.at(2000);
		wakes.at(Infinity);
		expect(scheduled).toEqual([1000, 2000]);
	});

	it('gives a second round to something that falls due while a moment is being handled', () => {
		const scheduled: number[] = [];
		const wakes = new Wakes(at => scheduled.push(at));
		wakes.at(1000);
		wakes.begin(1000);
		wakes.at(1000);
		expect(scheduled).toEqual([1000, 1000]);
	});
});
