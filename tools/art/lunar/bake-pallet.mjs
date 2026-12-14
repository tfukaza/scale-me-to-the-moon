// Rebuild only the pallet-yard experiment, leaving all release assets untouched.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const sheet = new PNG({ width: 800, height: 780 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function add(type, index, x, y) {
		const scale = 6;
		const data = await page.evaluate(
			async (args) => (await import('/pallet.js')).bakeCargo(...args),
			[type, index, scale],
		);
		const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, type + ' ' + index);
		assert.ok(x + cell.width <= sheet.width && y + cell.height <= sheet.height);
		PNG.bitblt(cell, sheet, 0, 0, cell.width, cell.height, x, y);
	}
	await add('dock', 3, 0, 0);
	for (let i = 0; i < 10; i++) {
		await add('shelf', i, (i % 5) * 160, 332 + Math.floor(i / 5) * 112);
		await add('chamber', i, (i % 5) * 160, 556 + Math.floor(i / 5) * 112);
	}
	await add('dock', 8, 0, 112);
	await add('dock', 9, 144, 112);
	for (let i = 0; i < 6; i++) {
		await add('box', i, i * 44, 224);
		await add('tray', i, i * 44, 260);
		await add('packet', i, i * 44, 296);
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
