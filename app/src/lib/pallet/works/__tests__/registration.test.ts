import { expect, it } from 'vitest';
import { registration } from '../registration';

it('projects each corner onto the deck grid and leaves the center and seams clear', () => {
	for (const radius of [22, 43, 78, 126]) {
		for (const mark of ['selected', 'hover', 'available', 'remove'] as const) {
			const pixels = new Set<string>();
			const pen = {
				fillStyle: '#789abc',
				fillRect(x: number, y: number, w: number, h: number) {
					if (w !== 2 || h !== 2) return;
					pixels.add([x + 1 - 200, y + 1 - 150].join());
				},
			};
			registration(pen, 200, 150, radius, mark);
			expect(pen.fillStyle).toBe('#789abc');
			const rise = Math.round(radius * 14 / 24);
			for (const side of [-1, 1]) {
				expect(pixels.has([side * radius, 0].join())).toBe(true);
				expect(pixels.has([0, side * rise].join())).toBe(true);
			}
			for (const pixel of pixels) {
				const [x, y] = pixel.split(',').map(Number);
				expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
				expect(Math.abs(Math.abs(y) - (radius - Math.abs(x)) * 14 / 24)).toBeLessThan(1.01);
				expect(pixels.has([-x, -y].join())).toBe(true);
				expect(Math.abs(Math.abs(x) - radius / 2)).toBeGreaterThan(radius / 12);
			}
		}
	}
});
