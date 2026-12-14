import { describe, expect, it } from 'vitest';
import { PieceBins } from '../piece-bins';
import { piece } from '../order';

describe('Keyed stock', () => {
	it('removes one reserved item while a second slot stays on the shelf', () => {
		const bins = new PieceBins<string>();
		const cone = piece(0, 'X');
		const tank = piece(4, 'Y');
		bins.put('aisle', cone);
		bins.put('aisle', tank);
		expect(bins.take('aisle', 0)).toEqual(cone);
		expect(bins.take('aisle', 0)).toBeUndefined();
		expect(bins.takeBox('aisle')).toEqual([tank]);
		expect(bins.takeBox('aisle')).toEqual([]);
	});
	it('keeps snapshots of independent reports across replacements and restart', () => {
		const bins = new PieceBins<number>();
		const draft = piece(0, 'June');
		const revision = piece(0, 'June', 2);
		const final = piece(2, 'July');
		bins.put(1, draft);
		bins.put(2, final);
		const cached = bins.clone(1);
		expect(bins.put(1, revision)).toBe(true);
		expect(bins.put(1, draft)).toBe(false);
		expect(bins.clone(1)).toEqual([revision]);
		expect(bins.clone(2)).toEqual([final]);
		bins.clear();
		expect(bins.clone(1)).toEqual([]);
		expect(cached).toEqual([draft]);
	});
});
