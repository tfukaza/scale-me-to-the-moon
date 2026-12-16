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
	seated = [],
	turns = [],
	tags = [],
	bands = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function cell(key, gap, turn, plug) {
		const data = await page.evaluate(async ([key, gap, turn, plug]) => {
			const { jointFrame, turnFrame } = await import('/pallet-joints.js');
			return gap === null ? turnFrame(key, turn, plug) : jointFrame(key, gap);
		}, [key, gap, turn, plug]);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		const image = raster(src, 6, 'Joint ' + key + ' ' + gap);
		// The loose badges and bands travel on the same carriers as the joints.
		return atlas.add(outlineCargo(image));
	}
	// Keep the original six deck/inspection stops within the finer stroke.
	const travel = [14, 12, 8, 4, 1, 0];
	const flip = [];
	for (let n = 0; n <= 20; n++) flip.push(await cell(0, null, n / 20, 0));
	for (let i = 0; i < 2; i++) {
		const keyed = [...flip];
		for (let pin = 1; pin <= 4; pin++) keyed.push(await cell(i, null, 1, pin / 4));
		turns.push(keyed);
		const row = [];
		for (let gap = 0; gap <= travel[0]; gap++) {
			const rect = await cell(i, gap);
			if (gap) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert.equal(rect[5], row[0][5] - gap, 'Tank rises one pixel at a time');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		seated.push(row);
		coupled.push(travel.map((gap) => row[gap]));
		tags.push(await cell(i, -1));
		bands.push(await cell(i, -2));
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(240);
const json = JSON.stringify({ coupled, seated, turns, tags, bands }) + '\n';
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
