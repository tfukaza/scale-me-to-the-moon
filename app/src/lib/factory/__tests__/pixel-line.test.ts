import { expect, it, vi } from 'vitest';
import { pixelLine } from '../pixel-line';

it('draws a stepped diagonal on whole pixels', () => {
	const fillRect = vi.fn();
	pixelLine({ fillRect }, 0.2, 0.2, 6.2, 3.2);
	expect(fillRect.mock.calls).toEqual([
		[0, 0, 2, 1],
		[2, 1, 2, 1],
		[4, 2, 2, 1],
		[6, 3, 1, 1],
	]);
});

it('merges straight runs in either direction and preserves the dash gaps', () => {
	const fillRect = vi.fn();
	pixelLine({ fillRect }, 2, 7, 2, 0, 1, 2);
	expect(fillRect.mock.calls).toEqual([
		[2, 6, 1, 2],
		[2, 2, 1, 2],
	]);
});
