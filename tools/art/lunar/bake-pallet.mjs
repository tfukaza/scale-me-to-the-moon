// Shared cargo templates, registered material masks and punched identification plates.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, bayer } from './studio.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const sheet = new PNG({ width: 288, height: 368 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const scale = 6;
	async function render(type, index, mask, reverse = false) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet.js')).bakeCargo(...args),
			[type, index, scale, mask, reverse],
		);
		const frame = PNG.sync.read(Buffer.from(data, 'base64'));
		if (process.argv.includes('--verify') && !reverse && (type === 'box' || type === 'tray' || type === 'film')) {
			const back = await render(type, index, mask, true);
			assert.ok(frame.data.equals(back.data), `Depth conflict on ${type} ${index} ${mask ?? 'base'}`);
		}
		return frame;
	}
	async function add(type, index, x, y) {
		const cell = raster(await render(type, index), scale, type + ' ' + index);
		// Give each independent load its own fading edge, never a second
		// border around a sticker or a material channel on the same load.
		if (type !== 'dock' && type !== 'film') outlineCargo(cell);
		assert.ok(x + cell.width <= sheet.width && y + cell.height <= sheet.height);
		PNG.bitblt(cell, sheet, 0, 0, cell.width, cell.height, x, y);
	}
	await add('dock', 3, 0, 0);
	await add('film', 0, 176, 332);
	for (let i = 0; i < 4; i++) await add('fitting', i, 44 * i, 332);
	await add('dock', 8, 0, 112);
	await add('dock', 9, 144, 112);
	// One template per shape. Pack three die-cut silhouettes into the RGB
	// lanes of a single mask. No other colors are rendered by the studio.
	async function material(type, index, tag, x, y, channel) {
		const raw = await render(type, index, tag);
		let area = 0;
		for (let v = 0; v < 36; v++)
			for (let u = 0; u < 44; u++) {
				let light = 0,
					count = 0;
				for (let j = 0; j < scale; j++)
					for (let i = 0; i < scale; i++) {
						const value = raw.data[((v * scale + j) * raw.width + u * scale + i) * 4];
						if (value) {
							light += value;
							count++;
						}
					}
				if (count < scale * scale * 0.42) continue;
				// Supersampling can include tape in a mostly empty edge cell.
				// Never tint transparent contact ink while recoloring the load.
				const template = tag === 'band' ? x - 44 : 0;
				if (sheet.data[4 * ((y + v) * sheet.width + template + u) + 3] !== 255) continue;
				const out = ((y + v) * sheet.width + x + u) * 4;
				const dither = (bayer[(u % 4) + (v % 4) * 4] - 7.5) * 2;
				sheet.data[out + channel] = tag === 'band' && type !== 'tray'
					? Math.min(255, Math.round((light / count + dither) / 24) * 24)
					: 255;
				sheet.data[out + 3] = 255;
				area++;
			}
		assert(area > 0, 'Empty ' + type + ' ' + tag + ' ' + index);
	}
	for (const [type, y] of [
		['box', 224],
		['tray', 260],
		['packet', 296],
	]) {
		for (const index of type === 'tray' ? [0] : [0, 3]) {
			const x = index * 44;
			await add(type, index, x, y);
			await material(type, index, 'band', x + 44, y, 0);
		}
		if (type !== 'packet') for (let key = 0; key < 3; key++) await material(type, key, 'seal', 88, y, key);
	}
} finally {
	await browser.close();
}
const path = '../../../app/static/machines/pallet-yard.png';
if (process.argv.includes('--verify')) {
	const baked = PNG.sync.read(readFileSync(path));
	assert.equal(baked.width, sheet.width);
	assert.equal(baked.height, sheet.height);
	assert.ok(baked.data.equals(sheet.data), 'Rebake pallet-yard.png');
} else {
	writeFileSync(path, PNG.sync.write(sheet));
}
