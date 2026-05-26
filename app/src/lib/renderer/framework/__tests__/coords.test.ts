import { describe, it, expect } from 'vitest';
import { cameraToWorld, worldToCamera, type Camera } from '../coords';

const cam: Camera = {
	x: 1000,
	y: 500,
	zoom: 1,
	viewportWidth: 800,
	viewportHeight: 600,
};

describe('cameraToWorld', () => {
	it('screen centre maps to camera (x, y)', () => {
		const w = cameraToWorld({ x: 400, y: 300 }, cam);
		expect(w).toEqual({ x: 1000, y: 500 });
	});
	it('screen top-left at zoom 1 maps to camera - half-viewport', () => {
		const w = cameraToWorld({ x: 0, y: 0 }, cam);
		expect(w).toEqual({ x: 1000 - 400, y: 500 - 300 });
	});
	it('respects zoom factor', () => {
		const zoomed = { ...cam, zoom: 2 };
		const w = cameraToWorld({ x: 0, y: 0 }, zoomed);
		// At zoom=2, each screen px = 0.5 world px → top-left is 200/300 world px from centre.
		expect(w).toEqual({ x: 1000 - 200, y: 500 - 150 });
	});
});

describe('worldToCamera', () => {
	it('camera (x, y) maps to screen centre', () => {
		const s = worldToCamera({ x: 1000, y: 500 }, cam);
		expect(s).toEqual({ x: 400, y: 300 });
	});
	it('inverse of cameraToWorld at zoom 1', () => {
		for (const sample of [
			{ x: 0, y: 0 },
			{ x: 800, y: 600 },
			{ x: 123, y: 456 },
		]) {
			const w = cameraToWorld(sample, cam);
			const back = worldToCamera(w, cam);
			expect(back.x).toBeCloseTo(sample.x);
			expect(back.y).toBeCloseTo(sample.y);
		}
	});
	it('inverse of cameraToWorld at zoom 0.5 and 3', () => {
		for (const zoom of [0.5, 3]) {
			const z: Camera = { ...cam, zoom };
			for (const sample of [
				{ x: 0, y: 0 },
				{ x: 800, y: 600 },
				{ x: 123, y: 456 },
			]) {
				const w = cameraToWorld(sample, z);
				const back = worldToCamera(w, z);
				expect(back.x).toBeCloseTo(sample.x);
				expect(back.y).toBeCloseTo(sample.y);
			}
		}
	});
});
