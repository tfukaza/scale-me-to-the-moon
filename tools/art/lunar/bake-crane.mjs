import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { artStudio, enamel, bayer, nearest } from './studio.mjs';
import { cranePath, rig } from './crane-rig.js';

const out = '../../../app/static/lunar/';
mkdirSync(out, { recursive: true });
const { width, height, poses, columns, tail } = rig;
// Reserve the last three cells for the raw and flat comparisons and a
// repeating piece of both vertical jackets in all three treatments.
const atlas = new PNG({ width: columns * width, height: Math.ceil((poses + 3) / columns) * height });
function put(cell, x, y, rgba) {
	const offset = (Math.floor(cell / columns) * height + y) * atlas.width + (cell % columns) * width + x;
	atlas.data.set(rgba, 4 * offset);
}

function bake(image, pose) {
	const scale = image.width / width;
	for (let y = 0; y < height + (pose ? 0 : tail.height); y++) {
		for (let x = 0; x < width; x++) {
			const a = [0, 0, 0, 0];
			for (let j = 0; j < scale; j++)
				for (let i = 0; i < scale; i++) {
					const p = ((y * scale + j) * image.width + x * scale + i) * 4;
					for (let k = 0; k < 4; k++) a[k] += image.data[p + k] / (scale * scale);
				}
			if (a[3] < 128) continue;
			if (!x || !y || x === width - 1) throw new Error('Clipped crane at pose ' + pose);
			const pixel = nearest(a, enamel, (bayer[(y % 4) * 4 + (x % 4)] - 7.5) * 1.2);
			if (y < height) {
				put(pose, x, y, pixel);
				if (!pose) {
					put(poses, x, y, [...a.slice(0, 3), 255]);
					put(poses + 1, x, y, nearest(a, enamel, 0));
				}
			} else {
				const u = x - tail.x;
				if (u < 0 || u >= tail.width) throw new Error('Clipped optical drop');
				put(poses + 2, u, y - height, pixel);
				put(poses + 2, u + tail.width, y - height, [...a.slice(0, 3), 255]);
				put(poses + 2, u + tail.width * 2, y - height, nearest(a, enamel, 0));
			}
		}
	}
}
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const render = async (pose, study = false) =>
		Buffer.from(
			await page.evaluate(async (args) => (await import('/models.js')).render('crane', 1, ...args), [pose, study]),
			'base64',
		);
	for (let i = 0; i < poses; i++) bake(PNG.sync.read(await render(i)), i);
	const film = new PNG({ width: width * 7, height: height * 3 });
	for (let i = 0; i < 21; i++) {
		const src = PNG.sync.read(
			Buffer.from(
				await page.evaluate(async (i) => (await import('/models.js')).render('crane', 1, 0, false, i), i),
				'base64',
			),
		);
		const cell = new PNG({ width, height });
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				const offset = (y * 8 * src.width + x * 8) * 4;
				let a = 0,
					r = 0,
					g = 0,
					b = 0;
				for (let j = 0; j < 8; j++)
					for (let k = 0; k < 8; k++) {
						const p = offset + (j * src.width + k) * 4;
						a += src.data[p + 3];
						r += src.data[p];
						g += src.data[p + 1];
						b += src.data[p + 2];
					}
				if (a >= 128 * 64)
					cell.data.set(
						nearest([r / 64, g / 64, b / 64], enamel, (bayer[(y % 4) * 4 + (x % 4)] - 7.5) * 1.2),
						(y * width + x) * 4,
					);
			}
		PNG.bitblt(cell, film, 0, 0, width, height, (i % 7) * width, Math.floor(i / 7) * height);
	}
	writeFileSync(out + 'crane-life.png', PNG.sync.write(film));
	const study = await render(5, true);
	writeFileSync(out + 'crane.png', study);
	writeFileSync(out + 'crane-sheet.png', PNG.sync.write(atlas));
	writeFileSync(
		'../../../app/src/lib/factory/lunar-crane.json',
		JSON.stringify({ ...rig, paths: Array.from({ length: poses }, (_, i) => cranePath(i)) }) + '\n',
	);
} finally {
	await browser.close();
}
