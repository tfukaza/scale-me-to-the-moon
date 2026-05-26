import { describe, it, expect } from 'vitest';
import { symmetricSpread } from '../link-arranger';

describe('symmetricSpread', () => {
	it('returns an empty array for n=0', () => {
		expect(symmetricSpread(0, 4)).toEqual([]);
	});
	it('returns a single zero offset for n=1', () => {
		expect(symmetricSpread(1, 4)).toEqual([0]);
	});
	it('symmetric for n=2', () => {
		expect(symmetricSpread(2, 4)).toEqual([-2, 2]);
	});
	it('symmetric for n=3 (centred on zero)', () => {
		expect(symmetricSpread(3, 4)).toEqual([-4, 0, 4]);
	});
	it('symmetric for n=4', () => {
		expect(symmetricSpread(4, 4)).toEqual([-6, -2, 2, 6]);
	});
	it('respects step argument', () => {
		expect(symmetricSpread(3, 10)).toEqual([-10, 0, 10]);
	});
});
