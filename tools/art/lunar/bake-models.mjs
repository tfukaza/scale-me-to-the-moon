import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-models.png';
const manifest = '../../../app/src/lib/pallet/works/models.json';
const atlas = new YardSheet();
const rockets = [],
	cones = [],
	engines = [],
	ghosts = [],
	links = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function cell(style, index, frame = 5) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-models.js')).modelFrame(...args),
			[style, index, frame],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(src, 6, style + ' ' + index + ' ' + frame));
		assert(rect[2] <= 16, 'Too wide for carrier');
		assert(rect[3] <= (frame === 5 ? 26 : 36), 'Too tall for carrier');
		return rect;
	}
	for (let i = 0; i < 2; i++) cones.push(await cell('cone', i));
	for (let i = 0; i < 3; i++) {
		engines.push(await cell('engine', i));
		ghosts.push(await cell('ghost', i));
		links.push(await cell('link', i));
	}
	for (let i = 0; i < 6; i++) {
		const row = [];
		for (let f = 0; f < 6; f++) {
			const rect = await cell('rocket', i, f);
			if (f) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert(rect[5] > row[f - 1][5], 'Payload must descend');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		rockets.push(row);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(112);
const json = JSON.stringify({ rockets, cones, engines, ghosts, links }) + '\n';
if (process.argv.includes('--verify')) {
	const file = PNG.sync.read(readFileSync(image));
	assert.equal(file.width, sheet.width);
	assert.equal(file.height, sheet.height);
	assert.ok(file.data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(image, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
