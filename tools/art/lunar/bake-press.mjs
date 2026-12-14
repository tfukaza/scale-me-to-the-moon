import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-press.png';
const manifest = '../../../app/src/lib/pallet/works/press.json';
const atlas = new YardSheet();
const frames = [];
let stops, offset;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	({ stops, offset } = await page.evaluate(async () => {
		const { stops, offset } = await import('/pallet-press.js');
		return { stops, offset };
	}));
	for (let phase = 0; phase < stops.length; phase++) {
		const data = await page.evaluate(async (i) => (await import('/pallet-press.js')).pressFrame(i), phase);
		const art = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(art, 6, 'Press ' + phase));
		if (frames.length) assert.deepEqual(rect, frames[0], 'Rack registration changed');
		frames.push(rect);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(2 * frames[0][2]);
const json = JSON.stringify({ frames, stops, offset }) + '\n';
if (process.argv.includes('--verify')) {
	const file = PNG.sync.read(readFileSync(image));
	assert.equal(file.width, sheet.width);
	assert.equal(file.height, sheet.height);
	assert.ok(file.data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(image, PNG.sync.write(sheet, { deflateStrategy: 0 }));
	writeFileSync(manifest, json);
}
