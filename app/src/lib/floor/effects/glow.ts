// The glow of a highlighted target: the same picture for a module, a building and a cable. Its sprite is painted once
// more into a scratch raster and tinted, then drawn as a rim one art pixel wide round the sprite and, for some tones, as
// a wash over it. Everything is in art pixels, so the glow sits on the pixel grid of what it surrounds.
import type { Tone } from '../target';

/** A tone's colour, and how strongly it washes over the sprite: 0 leaves the sprite as it is inside its rim. */
export const glowTones: Readonly<Record<Tone, { readonly color: string; readonly wash: number }>> = {
	hover: { color: '#ffffff', wash: 0.36 },
	selected: { color: '#4f9dff', wash: 0 },
	remove: { color: '#ff4d4d', wash: 0.5 },
};

type Pen = CanvasRenderingContext2D;
/** One art pixel each way: where the tinted shape is drawn to rim the sprite. */
const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * A glow painter with its own scratch raster, kept between frames and grown only when a larger sprite needs it.
 * `glow(c, tone, x, y, w, h, paint)` draws what `paint` draws, glowing in `tone`: `paint` is called twice, once on the
 * scratch raster and once on `c`, and must draw the same picture both times. The box is in `c`'s own coordinates, in
 * whole art pixels; what `paint` draws outside it is drawn but does not glow.
 *
 * A sprite painted in several pieces among others, as a module is over the cells of its deck, glows as one shape:
 * `glow.rim` draws the rim before its first piece and `glow.wash` the wash after its last, each from the whole picture.
 */
export function glower() {
	let scratch: Pen | undefined;
	/** Paints the picture on the scratch raster as one flat shape in the tone's colour. */
	const shape = (tone: Tone, x: number, y: number, w: number, h: number, paint: (pen: Pen) => void) => {
		if (!scratch) scratch = document.createElement('canvas').getContext('2d')!;
		const raster = scratch.canvas;
		if (raster.width < w || raster.height < h) {
			raster.width = Math.max(raster.width, w);
			raster.height = Math.max(raster.height, h);
		}
		scratch.setTransform(1, 0, 0, 1, 0, 0);
		scratch.globalCompositeOperation = 'source-over';
		scratch.globalAlpha = 1;
		scratch.imageSmoothingEnabled = false;
		scratch.clearRect(0, 0, w, h);
		scratch.setTransform(1, 0, 0, 1, -x, -y);
		paint(scratch);
		scratch.setTransform(1, 0, 0, 1, 0, 0);
		scratch.globalAlpha = 1;
		scratch.globalCompositeOperation = 'source-in';
		scratch.fillStyle = glowTones[tone].color;
		scratch.fillRect(0, 0, w, h);
		return raster;
	};
	const stampRim = (c: Pen, raster: HTMLCanvasElement, x: number, y: number, w: number, h: number) => {
		for (const [dx, dy] of rim) c.drawImage(raster, 0, 0, w, h, x + dx, y + dy, w, h);
	};
	const stampWash = (c: Pen, raster: HTMLCanvasElement, tone: Tone, x: number, y: number, w: number, h: number) => {
		const alpha = c.globalAlpha;
		c.globalAlpha = alpha * glowTones[tone].wash;
		c.drawImage(raster, 0, 0, w, h, x, y, w, h);
		c.globalAlpha = alpha;
	};
	const glow = (c: Pen, tone: Tone, x: number, y: number, w: number, h: number, paint: (pen: Pen) => void) => {
		const raster = shape(tone, x, y, w, h, paint);
		stampRim(c, raster, x, y, w, h);
		paint(c);
		if (glowTones[tone].wash) stampWash(c, raster, tone, x, y, w, h);
	};
	return Object.assign(glow, {
		/** The rim alone, to lie under the picture: draw it before the picture's first piece. */
		rim(c: Pen, tone: Tone, x: number, y: number, w: number, h: number, paint: (pen: Pen) => void) {
			stampRim(c, shape(tone, x, y, w, h, paint), x, y, w, h);
		},
		/** The wash alone, to lie over the picture: draw it after the picture's last piece. */
		wash(c: Pen, tone: Tone, x: number, y: number, w: number, h: number, paint: (pen: Pen) => void) {
			if (glowTones[tone].wash) stampWash(c, shape(tone, x, y, w, h, paint), tone, x, y, w, h);
		},
	});
}
