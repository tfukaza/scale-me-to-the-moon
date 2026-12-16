// Only the bench and job cassettes are new. The heads use pallet-local.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-task.png';
const manifest = '../../../app/src/lib/pallet/works/task-machine.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [kind, count] of Object.entries({
		body: 1, rim: 1, collar: 5, lamp: 2, film: 2, empty: 1, ready: 1, quick: 13, final: 13,
	})) {
		const cells = frames[kind] = [];
		for (let k = 0; k < count; k++) {
			const image = await stableFrame(page, (args) => import('/pallet-task.js').then((m) => m.taskFrame(...args)),
				[kind, k], 'Task ' + kind + '/' + k);
			const cell = atlas.add(image);
			if (kind === 'body') assert.deepEqual([cell[2], cell[4], cell[3] + cell[5]], [96, -48, 28], '2×2 bench');
			cells.push(cell);
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(192);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
