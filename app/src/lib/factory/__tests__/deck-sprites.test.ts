import { describe, expect, it } from 'vitest';
import { deckVariant } from '../deck-sprites';

describe('deck finishes', () => {
	it('uses every finish equally and stays fixed as the camera moves', () => {
		const histogram = new Uint16Array(16);
		for (let row = 0; row < 16; row++)
			for (let col = 0; col < 16; col++) histogram[deckVariant(col, row)]++;
		expect([...histogram]).toEqual(Array(16).fill(16));
	});

	it('wraps on the same horizontal and vertical seams as the GPU repeat', () => {
		// Screen steps are (24,14) and (-24,14). A 768px shift in X
		// moves 16 columns forward and 16 rows back. A 448px shift in Y
		// moves 16 columns and 16 rows forward.
		for (let row = 0; row < 16; row++)
			for (let col = 0; col < 16; col++) {
				const center = deckVariant(col, row);
				expect(deckVariant(col + 16, row - 16)).toBe(center);
				expect(deckVariant(col - 16, row - 16)).toBe(center);
			}
	});
});
