import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/wheel.json';
const path = '../../../app/static/machines/pallet-wheel.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = [];
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	for (let mask = 0; mask < 8; mask++) {
		const row = [];
		frames.push(row);
		for (let pose = 0; pose < 9; pose++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-wheel.js')).bakeWheel(...args),
				[mask, pose / 9],
			);
			const src = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, mask + ' ' + pose);
			row.push(atlas.add(src));
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(192);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
