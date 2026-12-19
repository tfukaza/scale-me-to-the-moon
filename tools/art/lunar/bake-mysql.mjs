import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-mysql.png';
const manifest = '../../../app/src/lib/pallet/works/mysql.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [kind, count] of Object.entries({ body: 1, beam: 11, front: 1, left: 6, right: 6, lift: 2 })) {
		const cells = frames[kind] = [];
		for (let k = 0; k < count; k++) {
			const image = await stableFrame(page, (args) => import('/pallet-mysql.js').then((m) => m.mysqlFrame(...args)),
				[kind, k], 'MySQL ' + kind + '/' + k);
			const cell = atlas.add(image);
			if (kind === 'body') assert.deepEqual([cell[2], cell[4], cell[3] + cell[5]], [144, -72, 42], '3×3 storage skid');
			cells.push(cell);
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(288);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
