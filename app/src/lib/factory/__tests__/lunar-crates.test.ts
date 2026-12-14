import { describe, expect, it } from 'vitest';
import { bands, colorTape } from '../lunar-crates';

describe('crate tape mask', () => {
	it.each(Object.entries(bands))('recolors only the %s tape while retaining shade and alpha', (_, color) => {
		const pixels = new Uint8ClampedArray([211, 138, 74, 255, 240, 235, 225, 255, 128, 128, 128, 200, 0, 0, 0, 0]);
		const mask = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255, 255, 255, 255, 255]);
		colorTape(pixels, mask, color);
		const rgb = [color >> 16, (color >> 8) & 255, color & 255];
		expect([...pixels]).toEqual([
			211,
			138,
			74,
			255,
			...rgb,
			255,
			...rgb.map((v) => Math.round((v * 128) / 255)),
			200,
			0,
			0,
			0,
			0,
		]);
	});
});
