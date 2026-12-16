import { expect, it } from 'vitest';
import { Reservations } from '../reservations';

it('rejects zero-cost work without releasing a busy lane or blocking the next valid job', () => {
	const lanes = new Reservations<number>();
	expect(lanes.reserve(0, 3, 4)).toBe(3);
	for (const bad of [0, -1, Infinity, NaN]) expect(() => lanes.reserve(0, 4, bad)).toThrow(RangeError);
	expect(lanes.reserve(0, 4, 0.5)).toBe(7);
	expect(lanes.free(0)).toBe(7.5);
	expect(lanes.reserve(1, 4, 0.5)).toBe(4);
});
