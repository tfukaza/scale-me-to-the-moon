import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/pallet-log.png';
const manifest = '../../../app/src/lib/pallet/works/log-paper.json';
const colors = JSON.parse(readFileSync('../../../app/src/lib/pallet/works/part-light.json'));
const lights = [0, 0xffefb0, 0x8bfac1, 0xfe503e, 0xffc85e, ...colors.map(c => parseInt(c.slice(1),16))];
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
try {
	const page = await artStudio(browser);
	Object.assign(frames, await page.evaluate(async () => {
		const { seats, files } = await import('/pallet-log.js');
		return { seats, files };
	}));
	for (const mount of [frames.files, frames.seats]) {
		assert.equal(mount[1][0] - mount[0][0], 24);
		assert.equal(mount[1][1] - mount[0][1], 14);
	}
	for (const [layer, count] of Object.entries({
		base: 1, drive: 16, latch: 16, shoe: 17, lens: lights.length, original: 14, revised: 14,
	})) {
		const row = frames[layer] = [];
		const poses = [];
		for (let i = 0; i < count; i++) {
			const cell = await stableFrame(page,
				args => import('/pallet-log.js').then(m => m.logFrame(...args)),
				[layer, layer === 'lens' ? lights[i] : i], layer + ' ' + i);
			if (layer === 'original' || layer === 'revised') outlineCargo(cell);
			// The spring crosses the same elevation twice while settling.
			if (layer !== 'latch') assert(!poses.some(p => p.equals(cell.data)), 'Duplicate ' + layer + ' ' + i);
			poses.push(cell.data);
			row.push(atlas.add(cell));
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(512);
for (const strip of [frames.original, frames.revised]) {
	// Every edition runs through the same closed mouth. Its bottom
	// stays put even though the clear margins change as the ticket rises.
	const bottom = strip[0][5] + strip[0][3];
	for (const cell of strip) assert(Math.abs(cell[5] + cell[3] - bottom) <= 1, 'Unseated log paper');
}
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(file)).data.equals(sheet.data));
	assert.deepEqual(JSON.parse(readFileSync(manifest, 'utf8')), frames);
} else {
	writeFileSync(file, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
