import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-gate.png';
const manifest = '../../../app/src/lib/pallet/works/gate.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	frames.track = await page.evaluate(async () => (await import('/pallet-gate.js')).track);
	for (const row of frames.track) {
		assert.equal(row.length, 49);
		assert.equal(row[48][0] - row[0][0], 48);
		assert.equal(row[48][1] - row[0][1], 28);
	}
	for (const [id, count] of Object.entries({ case: 1, bed: 1, belt: 9, piston: 9, latch: 9, front: 4, shutter: 7, slide: 10 })) {
		const rows = frames[id] = [];
		for (const lane of id === 'case' ? [0] : id === 'shutter' ? [0, 1, 2, 3] : [0, 1]) {
			const row = [];
			rows.push(row);
			const poses = [];
			for (let i = 0; i < count; i++) {
				const cell = await stableFrame(page,
					args => import('/pallet-gate.js').then(m => m.gateFrame(...args)), [id, lane, i], id + ' ' + lane + '/' + i);
				assert(!poses.some(p => p.equals(cell.data)), 'Duplicate frame ' + id + ' ' + lane + '/' + i);
				poses.push(cell.data);
				row.push(atlas.add(cell));
			}
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(512);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
