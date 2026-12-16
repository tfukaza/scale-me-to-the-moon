import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-processor.png';
const manifest = '../../../app/src/lib/pallet/works/processor.json';
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let frames;
try {
	const page = await artStudio(browser);
	const bake = async (pose, tier = 0, head = false) => atlas.add(await stableFrame(page,
		args => import('/pallet-processor.js').then(m => m.bakeProcessor(...args)),
		[pose, tier, head], 'Processor ' + pose + ' rack ' + tier + (head ? ' die' : '')));
	const idle = await bake(-1), jam = await bake(-2), breathe = await bake(-3);
	const seats = await page.evaluate(() => import('/pallet-processor.js').then(m => m.processorMounts()));
	const work = [], die = [], racks = [];
	for (let i = 0; i < seats.length; i++) {
		work.push(await bake(i));
		die.push(await bake(i, 0, true));
	}
	for (let i = 1; i <= 4; i++) racks.push(await bake(0, i));
	frames = { idle, breathe, jam, work, die, seats, racks, pitch: 12 };
} finally {
	await browser.close();
}
const sheet = atlas.pack(512);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	const file = PNG.sync.read(readFileSync(image));
	assert.ok(file.data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(image, PNG.sync.write(sheet, { deflateStrategy: 0 }));
	writeFileSync(manifest, json);
}
