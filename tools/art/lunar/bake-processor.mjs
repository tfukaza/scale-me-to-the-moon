import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-processor.png';
const manifest = '../../../app/src/lib/pallet/works/processor.json';
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let frames;
try {
	const page = await artStudio(browser);
	async function render(pose, tier = 0, cargo = 'box') {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-processor.js')).bakeProcessor(...args),
			[pose, tier, cargo],
		);
		return raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'Processor ' + pose + ' rack ' + tier);
	}
	const bake = async (pose, tier) => atlas.add(await render(pose, tier));
	const idle = await bake(-1),
		jam = await bake(-2),
		breathe = await bake(-3);
	const work = [],
		racks = [];
	// All loads share the same housing and crank. Pack only the small patch
	// that differs behind the near lip, including cast shadows.
	function patch(base, open) {
		let visible = false;
		for (let at = 0; at < open.data.length; at += 4) {
			assert.equal(base.data[at + 3], open.data[at + 3]);
			if (open.data.readUInt32LE(at) === base.data.readUInt32LE(at)) open.data.writeUInt32LE(0, at);
			else visible = true;
		}
		return visible ? atlas.add(open) : null;
	}
	const read = [], receipt = [];
	for (let i = 0; i < 24; i++) {
		const base = await render(i);
		work.push(atlas.add(base));
		read.push(patch(base, await render(i, 0, 'read')));
		receipt.push(patch(base, await render(i, 0, 'receipt')));
	}
	assert(receipt[12] && !receipt[0] && !receipt[23], 'Receipt must rise from and return to the well');
	for (let i = 1; i <= 4; i++) racks.push(await bake(0, i));
	frames = { idle, breathe, jam, work, read, receipt, racks, pitch: 12 };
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
