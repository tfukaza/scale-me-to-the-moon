import { alignedSpan } from '../pixel-density';
import { describe, expect, it } from 'vitest';
import { boardPoint, project } from '../isometric';
import { cameraFrame, fitPixels, zoomCenter } from '../pixel-camera';

describe.each([1, 1.25, 1.5, 2, 2.625])('pixel camera at DPR %s', (dpr) => {
	it('pads the raster to a whole CSS size without losing any part of the viewport', () => {
		for (const span of [493, 512, 1056, 1108]) {
			const scale = 2 / dpr;
			const raster = alignedSpan(span, scale);
			expect(raster).toBeGreaterThanOrEqual(span);
			expect(raster * scale).toBeCloseTo(Math.round(raster * scale));
		}
	});
	it('keeps physical pixels square and the board under the pointer during zoom', () => {
		const w = 851,
			h = 507;
		const pixels = fitPixels(w, h, { left: 0, top: 0, width: 1050, height: 640 }, dpr);
		const scale = pixels / dpr,
			next = (pixels + 1) / dpr;
		const view = cameraFrame(w, h, { x: 514.3, y: 297.7 }, scale);
		expect(Number.isInteger(scale * dpr)).toBe(true);
		expect(Number.isInteger(view.left)).toBe(true);
		const p = { x: 299, y: 135 };
		const zoom = cameraFrame(w, h, zoomCenter(view, p, w, h, scale, next), next);
		const before = project(boardPoint(p, { x: -view.left * scale, y: -view.top * scale }, scale));
		const after = project(boardPoint(p, { x: -zoom.left * next, y: -zoom.top * next }, next));
		expect(Math.abs(before.x - after.x)).toBeLessThanOrEqual(0.501);
		expect(Math.abs(before.y - after.y)).toBeLessThanOrEqual(0.501);
	});
});
