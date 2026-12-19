import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-bucket.png';
const manifest = '../../../app/src/lib/pallet/works/bucket.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [kind, count] of Object.entries({ body: 1, rim: 1, left: 8, right: 8, latches: 6, hoists: 2, dogs: 2 })) {
		const cells = frames[kind] = [];
		for (let k = 0; k < count; k++) {
			const image = await stableFrame(page, (args) => import('/pallet-bucket.js').then((m) => m.bucketFrame(...args)),
				[kind, k], 'Bucket ' + kind + '/' + k);
			const cell = atlas.add(image);
			if (kind === 'body') assert.deepEqual([cell[2], cell[4], cell[3] + cell[5]], [144, -72, 42], '3×3 storage skid');
			cells.push(cell);
		}
	}
	// Keep the slot registered to the model instead of estimating it from the rendered canvas.
	frames.slots = [];
	for (let lane = 0; lane < 2; lane++) {
		const slot = await stableFrame(page, (args) => import('/pallet-bucket.js').then((m) => m.bucketFrame(...args)),
			['slot', lane], 'Bucket drive slot ' + lane);
		const columns = [];
		for (let x = 0; x < slot.width; x++) {
			let top = slot.height, bottom = -1;
			for (let y = 0; y < slot.height; y++) if (slot.data[(y * slot.width + x) * 4 + 3]) {
				top = Math.min(y, top);
				bottom = y;
			}
			if (bottom >= top) columns.push([x - 80, top - 122, bottom + 1 - top]);
		}
		const [, , width, height, left, top] = frames.dogs[lane];
		assert(columns.length >= 4 && columns.some(([x, y, h]) =>
			x >= left && x < left + width && y < top + height && y + h > top), 'Drive shoe must read in the slot');
		frames.slots.push(columns);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(216);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
