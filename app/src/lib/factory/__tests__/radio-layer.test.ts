import { expect, it } from 'vitest';
import { RadioLayer } from '../radio-layer';

function raster() {
	const pixels = new Map<string, string>();
	return {
		pixels,
		fillStyle: '',
		globalAlpha: 1,
		getTransform: () => ({ a: 0.25, d: 0.25, e: 5, f: 2 }),
		save() {},
		restore() {},
		resetTransform() {},
		fillRect(x: number, y: number, w: number, h: number) {
			for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) pixels.set(u + ',' + v, this.fillStyle);
		},
	};
}

it('keeps distant dishes connected at title scale and drops removed links immediately', () => {
	const ctx = raster(),
		radio = new RadioLayer();
	radio.begin();
	radio.link(0, 0, 40, 20);
	radio.paint(ctx);
	for (let i = 0; i <= 10; i++) expect(ctx.pixels.get(5 + i + ',' + (2 + Math.floor(i / 2)))).toBe('#79c9e5');
	radio.begin();
	ctx.pixels.clear();
	radio.paint(ctx);
	expect(ctx.pixels.size).toBe(0);
});

it('draws a returning pulse above a later crossing beam and suppresses it on a fault', () => {
	const ctx = raster(),
		radio = new RadioLayer();
	radio.begin();
	radio.link(0, 20, 40, 20, false, false, 0.5, true);
	radio.link(20, 0, 20, 40);
	radio.paint(ctx);
	expect(ctx.pixels.get('10,7')).toBe('#bbffcf');
	radio.begin();
	ctx.pixels.clear();
	radio.link(0, 20, 40, 20, true, false, 0.5, true);
	radio.paint(ctx);
	expect(new Set(ctx.pixels.values())).toEqual(new Set(['#f79283']));
});

it('moves the wave between fixed endpoints and retracts to the mast in steps', () => {
	const radio = new RadioLayer();
	function draw(time: number, extent = 1) {
		const ctx = raster();
		radio.begin(time);
		radio.link(0, 40, 320, 40, false, false, Infinity, false, extent);
		radio.paint(ctx);
		return ctx.pixels;
	}
	const a = draw(0);
	const b = draw(300);
	for (const pixels of [a, b]) {
		expect(pixels.has('5,12')).toBe(true);
		expect(pixels.has('85,12')).toBe(true);
		expect(new Set([...pixels.keys()].map((key) => key.split(',')[0])).size).toBe(81);
	}
	expect(a).not.toEqual(b);
	expect(draw(300, 0.5).has('85,12')).toBe(false);
	expect(draw(300, 0).size).toBe(0);
});
