import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-wan.png';
const manifest = '../../../app/src/lib/pallet/works/wan.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	Object.assign(frames, await page.evaluate(async () => {
		const { isolationSteps, guideSamples, barPixels } = await import('/pallet-wan.js');
		return { isolationSteps, guideSamples, barPixels };
	}));
	for (const state of ['open', 'ready', 'fault']) {
		const row = frames[state] = {};
		for (const layer of ['case', 'front']) {
			const image = await stableFrame(page,
				args => import('/pallet-wan.js').then(m => m.wanFrame(...args)),
				[layer, state], 'WAN ' + layer + '/' + state);
			row[layer] = atlas.add(image);
		}
		assert.deepEqual([row.case[2], row.case[4], row.case[3] + row.case[5]], [144, -72, 42]);
	}
	frames.guides = [];
	let previous;
	for (let i = 0; i <= frames.isolationSteps; i++) {
		const image = await stableFrame(page,
			args => import('/pallet-wan.js').then(m => m.wanFrame(...args)), ['guide', i], 'WAN isolator ' + i);
		assert(!previous?.equals(image.data), 'Isolator did not move');
		previous = image.data;
		frames.guides.push(atlas.add(image));
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(432);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
