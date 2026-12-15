import { describe, expect, it } from 'vitest';
import { crate, strokes } from '../lunar-atlas.json';
import { bands, colorTape, steelStrip } from '../lunar-crates';

describe('crate tape mask', () => {
	it.each(Object.entries(bands))('recolors only the %s tape while retaining shade and alpha', (_, color) => {
		const pixels = new Uint8ClampedArray([
			211, 138, 74, 255, 240, 235, 225, 255, 128, 128, 128, 200, 0, 0, 0, 0,
		]);
		const mask = new Uint8ClampedArray([
			0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255, 255, 255, 255, 255,
		]);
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

it('distinguishes urgent and waiting steel crates by both tape and a projected break in the lid', () => {
	const width = crate.size * (strokes + 3);
	const station = (x: number, y: number) => (width * y + x) * 4;
	const pixels = new Uint8ClampedArray(width * crate.size * 4);
	const mask = new Uint8ClampedArray(pixels.length);
	const side = station(8, 13),
		top = station(12, 9),
		glint = station(10, 15);
	pixels.set([192, 128, 73, 192], glint);
	for (const offset of [side, top]) {
		pixels.set([240, 220, 200, 255], offset);
		mask.set([224, 224, 224, 255], offset);
	}
	const waiting = pixels.slice();
	steelStrip(waiting, mask, 'waiting');
	steelStrip(pixels, mask, 'urgent');
	expect(pixels[side]).toBeGreaterThan(pixels[side + 1]);
	expect(waiting[side]).toBeLessThan(waiting[side + 1]);
	expect([...pixels.slice(top, top + 4)]).toEqual([224, 224, 224, 255]);
	expect(waiting.slice(side, side + 4)).toEqual(waiting.slice(top, top + 4));
	expect(waiting.slice(glint, glint + 4)).toEqual(pixels.slice(glint, glint + 4));
	expect(pixels[glint + 2]).toBeGreaterThan(pixels[glint]);
	expect(pixels[glint + 3]).toBe(192);
	expect(pixels[3]).toBe(0);
});
