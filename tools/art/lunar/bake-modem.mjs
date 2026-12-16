import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { YardSheet } from './yard-sheet.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/works/modem.json';
const sprite = '../../../app/static/machines/pallet-modem.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const models = [];
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	// Span and native model size, then the two half-tile coordinates
	// of the turntable bearing. Even the short arm has its own perch.
	for (const [span, ratio, u, v] of [
		[50, 0.45, -5, -2],
		[46, 0.5, -5, -1],
		[58, 0.59, -6, -1],
		[103, 0.65, -7, 0],
	]) {
		// Rig artwork, pulses and drop sockets are local to the same bearing.
		// Only the camera-dependent fit checks use the launch pad origin.
		const rig = { bearing: [u / 2, v / 2], reach: 0, clearance: 0, frames: [], paths: [] };
		for (let pose = 0; pose <= 16; pose += 2) {
			const { data, paths, mount } = await page.evaluate(
				async (args) => (await import('/pallet-modem.js')).modem(...args),
				[span, ratio, u, v, pose],
			);
			assert.deepEqual(mount, [12 * (u - v), 7 * (u + v)]);
			const raw = PNG.sync.read(Buffer.from(data, 'base64'));
			// Leave room for the two hanging fibres to cross the lower crop.
			raw.data.fill(0, raw.width * 4 * 6 * 200);
			const image = raster(raw, 6, 'crane ' + span + ' pose ' + pose);
			const cut = 182;
			const tail = new PNG({ width: image.width, height: 16 });
			PNG.bitblt(image, tail, 0, cut, image.width, 16, 0, 0);
			image.data.fill(0, image.width * cut * 4);
			const cell = atlas.add(image);
			cell[4] += 80 - 200;
			cell[5] += 122 - 156;
			rig.reach = Math.max(rig.reach, -cell[4]);
			rig.clearance = Math.max(rig.clearance, 16 - cell[5]);
			cell[4] -= mount[0];
			cell[5] -= mount[1];
			for (const path of paths) for (let i = 0; i < path.length; i++) path[i] -= mount[i % 2];
			rig.frames.push(cell);
			rig.paths.push(paths);
			if (!pose) {
				rig.drop = atlas.add(tail);
				rig.drop[4] += 80 - 200 - mount[0];
				rig.drop[5] += 122 + cut - 156 - mount[1];
				assert.equal(rig.drop[3], 16);
			}
			for (const path of paths) assert(Math.abs(path.at(-2) - rig.paths[0][paths.indexOf(path)].at(-2)) <= 1);
		}
		models.push(rig);
		console.log({ span, reach: rig.reach, clearance: rig.clearance });
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(768);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(sprite)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(models));
} else {
	writeFileSync(sprite, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(models) + '\n');
}
