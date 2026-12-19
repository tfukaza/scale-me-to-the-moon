import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/search-reader.png';
const manifest = '../../../app/src/lib/pallet/works/search-reader.json';
const colors = JSON.parse(readFileSync('../../../app/src/lib/pallet/works/part-light.json'));
const contacts = [[0, false], ...colors.flatMap(c => [false, true].map(revised => [parseInt(c.slice(1), 16), revised]))];
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
try {
	const page = await artStudio(browser);
	frames.seats = await page.evaluate(async () => (await import('/search-reader.js')).seats);
	for (const [id, count] of Object.entries({ body: 1, lens: 16, back: 14, front: 14, indicator: 4, contact: contacts.length })) {
		const row = frames[id] = [], poses = [];
		for (let i = 0; i < count; i++) {
			const cell = await stableFrame(page,
				args => import('/search-reader.js').then(m => m.searchFrame(...args)), [id, id === 'contact' ? contacts[i] : i], id + '/' + i);
			assert(!poses.some(p => p.equals(cell.data)), 'Duplicate frame ' + id + ' ' + i);
			poses.push(cell.data);
			row.push(atlas.add(cell));
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(384);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
