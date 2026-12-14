// Rebuild only the pallet-yard experiment, leaving all release assets untouched.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const sheet = new PNG({ width: 104 + 16 * 55, height: 82 });
const reads = new PNG({ width: 136 * 6, height: 132 * 4 });
const browser = await chromium.launch({
	args: ['--enable-unsafe-swiftshader'],
});
try {
	const page = await artStudio(browser);
	let rest;
	async function add(index) {
		const scale = 6;
		const data = await page.evaluate(
			async (args) => (await import('/pallet-switch.js')).bakeSwitch(...args),
			[index, scale],
		);
		const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, 'switch ' + index);
		if (index === 8) rest = cell;
		for (let y = 0; y < cell.height; y++)
			for (let x = 0; x < cell.width; x++) {
				const pixel = (y * cell.width + x) * 4;
				if (x < 6 || x >= 110 || y < 19 || y >= 101)
					assert.equal(cell.data[pixel + 3], 0, 'Switch crop cuts into model');
				else if (x < 55 || y >= 88)
					assert.equal(cell.data.readUInt32BE(pixel), rest.data.readUInt32BE(pixel), 'Motion exceeds switch crop');
			}
		// Store the fixed saddles and base just once. The moving rectangle
		// includes portions with changing alpha, so split the rest pose at runtime.
		if (index === 8) PNG.bitblt(cell, sheet, 6, 19, 104, 82, 0, 0);
		else PNG.bitblt(cell, sheet, 55, 19, 55, 69, 104 + (index < 8 ? index : index - 1) * 55, 0);
	}
	await add(8);
	for (let i = 0; i < 17; i++) if (i !== 8) await add(i);
	for (let i = 0; i < 24; i++) {
		const data = await page.evaluate(async (phase) => (await import('/pallet-switch.js')).bakeRead(phase, 8), i + 1);
		const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), 8, 'read ' + i);
		PNG.bitblt(cell, reads, 0, 0, 136, 132, (i % 6) * 136, Math.floor(i / 6) * 132);
	}
} finally {
	await browser.close();
}
for (const [name, art] of [
	['switch', sheet],
	['read', reads],
]) {
	const path = '../../../app/static/machines/pallet-' + name + '.png';
	if (process.argv.includes('--verify')) {
		const baked = PNG.sync.read(readFileSync(path));
		assert.equal(baked.width, art.width);
		assert.equal(baked.height, art.height);
		assert.ok(baked.data.equals(art.data), 'Rebake ' + path);
	} else {
		writeFileSync(path, PNG.sync.write(art));
	}
}
