import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/receipts.json';
const path = '../../../app/static/machines/pallet-receipts.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	frames.slots = await page.evaluate(async () => (await import('/pallet-receipts.js')).positions());
	for (const [part, count] of Object.entries({ paper: 4, press: 21, lip: 1, catch: 2, jaws: 7 })) {
		const row = (frames[part] = []);
		for (let i = 0; i < count; i++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-receipts.js')).receiptFrame(...args),
				[part, i],
			);
			row.push(atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, part + ' ' + i)));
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
