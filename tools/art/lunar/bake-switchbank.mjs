import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/works/switchbank.json';
const path = '../../../app/static/machines/pallet-switchbank.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = [];
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 6; i++) {
		const row = [];
		for (let j = 0; j < 6; j++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-switchbank.js')).bankFrame(...args),
				[i, j],
			);
			row.push(atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'plug ' + i + ' ' + j)));
		}
		frames.push(row);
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
