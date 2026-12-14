import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-case.png';
const manifest = '../../../app/src/lib/pallet/works/case.json';
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const cells = {};
try {
	const page = await artStudio(browser);
	cells.sockets = await page.evaluate(async () => (await import('/pallet-case.js')).sockets);
	for (const mode of ['case', 'primary', 'secondary', 'cache', 'empty', 'reject', 'good']) {
		const data = await page.evaluate(async (s) => (await import('/pallet-case.js')).caseFrame(s), mode);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(src, 6, mode));
		// YardSheet's standard frame has its optical axis at x=80.
		rect[4] -= 80;
		cells[mode] = rect;
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(320);
const [, , w, h, u, v] = cells.case;
assert(w <= 320 && h <= 112 && u >= -160 && u + w <= 160);
cells.offset = -Math.round(v + h / 2);
const json = JSON.stringify(cells) + '\n';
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
