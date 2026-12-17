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
const prints = new YardSheet();
const frames = [],
	ghosts = [],
	tankBands = [];
let film;
let names;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	names = await page.evaluate(async () => (await import('/pallet-parts.js')).names);
	assert.equal(names.length, 6);
	async function render(index, step, loadOnly = false, mask = false) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-parts.js')).partFrame(...args),
			[index, step, loadOnly, mask],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		return raster(src, 6, (names[index] ?? 'Film') + ' ' + step);
	}
	async function cell(index, step, sheet = atlas) {
		const image = await render(index, step);
		if (step >= 0) outlineCargo(image, await render(index, step, true));
		const rect = sheet.add(image);
		if (index === 4 && step === 0) {
			// The bottle translates by exactly one pixel per pose. A single
			// grayscale inlay follows the top of every trimmed lift frame.
			const mask = await render(index, step, false, true);
			const { left, top } = sheet.cells.at(-1);
			for (let y = 0; y < rect[3]; y++)
				for (let x = 0; x < rect[2]; x++) {
					const p = 4 * ((top + y) * image.width + left + x);
					if (mask.data[p] < 128) continue;
					const light = Math.max(image.data[p], image.data[p + 1], image.data[p + 2]);
					tankBands.push([x, y, Math.min(255, 115 + Math.round(light * 0.8))]);
				}
		}
		return rect;
	}
	async function lift(i, sheet) {
		const row = [];
		for (let f = 0; f < 6; f++) {
			const rect = await cell(i, f, sheet);
			if (f) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert.equal(rect[5], row[0][5] - f, 'Uneven lift');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		return row;
	}
	for (let i = 0; i < names.length; i++) {
		frames.push(await lift(i, atlas));
		ghosts.push(await cell(i, -1));
	}
	film = await lift(names.length, prints);
} finally {
	await browser.close();
}
// Retain the six original part IDs and all existing atlas coordinates.
const stock = atlas.pack(128);
const strip = prints.pack(stock.width);
const sheet = new PNG({ width: stock.width, height: stock.height + strip.height });
PNG.bitblt(stock, sheet, 0, 0, stock.width, stock.height, 0, 0);
PNG.bitblt(strip, sheet, 0, 0, strip.width, strip.height, 0, stock.height);
for (const cell of film) cell[1] += stock.height;
const json = JSON.stringify({ frames, ghosts, names, film, tankBands }) + '\n';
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
