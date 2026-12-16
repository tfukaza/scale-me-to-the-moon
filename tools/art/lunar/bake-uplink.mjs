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
let holds, landing, base;
const frames = [],
	prints = [],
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
		const frame = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'lift ' + i);
		frames.push(atlas.add(frame));
		if (!i) base = frame;
		else {
			// Keep just the moving ink, lamp and paper on the fixed serializer.
			const raw = await page.evaluate(
				async (args) => (await import('/pallet-uplink.js')).uplink(...args).data,
				[step, i > 5, true],
			);
			const patch = raster(PNG.sync.read(Buffer.from(raw, 'base64')), 6, 'printer ' + i);
			for (let j = 0; j < patch.data.length; j += 4) {
				if (patch.data.readUInt32LE(j) === base.data.readUInt32LE(j)) patch.data[j + 3] = 0;
				else assert.equal(patch.data[j + 3], 255);
			}
			prints.push(atlas.add(patch));
		}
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
	const { data, bays } = await page.evaluate(async () => (await import('/pallet-uplink.js')).landing());
	assert.equal(bays.length, 2);
	const plate = atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'return drawer'));
	// The wider drawer frame has 12 extra pixels of clearance on each side.
	plate[4] -= 12;
	landing = { plate, bays };
} finally {
	await browser.close();
}
const sheet = atlas.pack(448);
const contents = JSON.stringify({ frames, sockets, holds, cassettes, landing, prints });
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), contents);
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, contents + '\n');
}
