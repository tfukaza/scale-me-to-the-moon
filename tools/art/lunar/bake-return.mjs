import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/works/returns.json';
const path = '../../../app/static/machines/pallet-return.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = [];
let sockets;
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	sockets = await page.evaluate(async () => (await import('/pallet-return.js')).sockets);
	for (let i = 0; i < 6; i++) {
		const row = [];
		for (let j = 0; j < (i === 0 ? 1 : 6); j++) {
			const data = await page.evaluate(
				async (args) => (await import('/pallet-return.js')).returns(...args),
				[i, j],
			);
			row.push(atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'bay ' + i + ' ' + j)));
		}
		frames.push(row);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(192);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify({ frames, sockets }));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify({ frames, sockets }) + '\n');
}
