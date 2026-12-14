import { PNG } from 'pngjs';
import { enamel, bayer, nearest } from './studio.mjs';

const palette = [
	...enamel,
	...'44364e 675072 895d90 b871a0 e6a1bd 4e292e 88383f b34040 d5594c e78769 70492d 9b6233 cc8139 ed9a45 fac67e'
		.split(' ')
		.map((c) => c.match(/../g).map((v) => parseInt(v, 16))),
];

export function raster(src, scale, label) {
	const width = src.width / scale,
		height = src.height / scale;
	const out = new PNG({ width, height });
	let filled = 0;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			let r = 0,
				g = 0,
				b = 0,
				a = 0;
			for (let j = 0; j < scale; j++) {
				let p = ((y * scale + j) * src.width + x * scale) * 4;
				for (let i = 0; i < scale; i++, p += 4) {
					const alpha = src.data[p + 3];
					a += alpha;
					r += src.data[p] * alpha;
					g += src.data[p + 1] * alpha;
					b += src.data[p + 2] * alpha;
				}
			}
			if (a < 128 * scale * scale) continue;
			if (!x || !y || x === width - 1 || y === height - 1) throw new Error(label + ' clipped at ' + x + ',' + y);
			filled++;
			const d = (bayer[(y % 4) * 4 + (x % 4)] - 7.5) * 1.15;
			out.data.set(nearest([r / a, g / a, b / a], palette, d), (y * width + x) * 4);
		}
	if (!filled) throw new Error(label + ' empty');
	return out;
}
