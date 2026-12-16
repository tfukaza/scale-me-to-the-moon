import { afterEach, expect, it, vi } from 'vitest';
import { spriteHit } from '../sprite-hit';

afterEach(() => vi.unstubAllGlobals());

it('tracks holes and opaque surfaces from the same cached atlas read, excluding contact ink', () => {
	const image = { naturalWidth: 6, naturalHeight: 5 } as HTMLImageElement;
	const data = new Uint8ClampedArray(6 * 5 * 4);
	for (let y = 1; y <= 3; y++) {
		for (let x = 1; x <= 4; x++) data[(y * 6 + x) * 4 + 3] = 255;
	}
	data[(2 * 6 + 2) * 4 + 3] = 0;
	data[(2 * 6 + 3) * 4 + 3] = 186;
	const getImageData = vi.fn(() => ({ data }));
	vi.stubGlobal('document', {
		createElement: () => ({ getContext: () => ({ drawImage: vi.fn(), getImageData }) }),
	});
	const frame = [1, 1, 4, 3, -2, -2];
	const open = spriteHit(image, frame);
	expect(open).toBe('path("M0 0H4V1H0ZM0 1H1V2H0ZM3 1H4V2H3ZM0 2H4V3H0Z")');
	expect(spriteHit(image, 1, 1, 1, 3)).toBe('path("M0 0H1V3H0Z")');
	expect(spriteHit(image, 2, 2, 2, 1)).toBe('inset(100%)');
	expect(spriteHit(image, 1, 1, 4, 3)).toBe(open);
	expect(getImageData).toHaveBeenCalledTimes(1);
});
