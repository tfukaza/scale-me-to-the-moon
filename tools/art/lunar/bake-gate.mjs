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
	for (const [id, count] of Object.entries({ case: 1, latch: 9, front: 4 })) {
		const row = frames[id] = [];
		for (let i = 0; i < count; i++) {
			const cell = await stableFrame(page,
				args => import('/pallet-gate.js').then(m => m.gateFrame(...args)), [id, i], id + ' ' + i);
			row.push(atlas.add(cell));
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
