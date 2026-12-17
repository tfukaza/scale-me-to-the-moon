import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-pods.png';
const manifest = '../../../app/src/lib/pallet/works/pod-rack.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	for (const [type, count] of [['base', 2], ['empty', 1], ['boot', 1], ['bootSupport', 1], ['head', 9], ['support', 9],
		['web', 9], ['upgrade', 9], ['video', 9], ['sidecar', 9], ['agent', 9], ['fault', 1], ['clamp', 3],
		['shuttle', 2], ['ram', 1]]) {
		const poses = frames[type] = [];
		for (let i = 0; i < count; i++) {
			const img = await stableFrame(page,
				async (args) => (await import('/pod-rack.js')).rack(...args),
				[type, i], 'host ' + type + ' ' + i);
			poses.push(atlas.add(img));
		}
	}
} finally {
	await browser.close();
}
const image = atlas.pack(192);
if (process.argv.includes('--verify')) {
	assert(PNG.sync.read(readFileSync(path)).data.equals(image.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(image));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
