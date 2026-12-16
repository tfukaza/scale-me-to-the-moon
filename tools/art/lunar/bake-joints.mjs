import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-joints.png';
const manifest = '../../../app/src/lib/pallet/works/joints.json';
const atlas = new YardSheet();
const coupled = [],
	tags = [],
	bands = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function cell(index, step) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-joints.js')).jointFrame(...args),
			[index, step],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		const image = raster(src, 6, 'joint ' + index + ' ' + step);
		return atlas.add(step < 0 ? image : outlineCargo(image));
	}
	for (let i = 0; i < 2; i++) {
		const row = [];
		for (let f = 0; f < 6; f++) {
			const rect = await cell(i, f);
			if (f) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert(rect[5] > row[f - 1][5], 'Tank must descend');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		coupled.push(row);
		tags.push(await cell(i, -1));
		bands.push(await cell(i, -2));
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(120);
const json = JSON.stringify({ coupled, tags, bands }) + '\n';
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
