import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-parts.png';
const manifest = '../../../app/src/lib/pallet/works/parts.json';
const atlas = new YardSheet();
const frames = [],
	ghosts = [];
let names;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	names = await page.evaluate(async () => (await import('/pallet-parts.js')).names);
	assert.equal(names.length, 6);
	async function render(index, step, loadOnly = false) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-parts.js')).partFrame(...args),
			[index, step, loadOnly],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		return raster(src, 6, names[index] + ' ' + step);
	}
	async function cell(index, step) {
		const image = await render(index, step);
		if (step >= 0) outlineCargo(image, await render(index, step, true));
		return atlas.add(image);
	}
	for (let i = 0; i < names.length; i++) {
		const row = [];
		for (let f = 0; f < 6; f++) {
			const rect = await cell(i, f);
			if (f) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert.equal(rect[5], row[0][5] - f, 'Uneven lift');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		frames.push(row);
		ghosts.push(await cell(i, -1));
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(128);
const json = JSON.stringify({ frames, ghosts, names }) + '\n';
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
