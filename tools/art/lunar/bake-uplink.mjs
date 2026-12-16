import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/works/uplink.json';
const path = '../../../app/static/machines/pallet-uplink.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let holds;
const frames = [],
	sockets = [],
	cassettes = [];
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 11; i++) {
		const step = i > 5 ? i - 5 : i;
		const {
			data,
			nests,
			holds: positions,
		} = await page.evaluate(
			async (args) => (await import('/pallet-uplink.js')).uplink(...args),
			[step, i > 5],
		);
		if (!i) holds = positions;
		else assert.deepEqual(positions, holds);
		frames.push(atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'lift ' + i)));
		if (i <= 5) sockets.push(nests);
		else assert.deepEqual(nests, sockets[step]);
	}
	for (const count of [2, 4, 8]) {
		const { data, bays } = await page.evaluate(
			async (n) => (await import('/pallet-uplink.js')).cassette(n), count,
		);
		assert.equal(bays.length, count);
		const plate = atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'adapter ' + count));
		cassettes.push({ plate, bays });
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(448);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify({ frames, sockets, holds, cassettes }));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify({ frames, sockets, holds, cassettes }) + '\n');
}
