import { assemblyPaths } from './pallet-assembler.js';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-assembler.png';
const dir = '../../../app/src/lib/pallet/works/';
const manifest = dir + 'assembler.json';
const { rockets, cone, engines, outlineRadius } = JSON.parse(readFileSync(dir + 'models.json', 'utf8'));
const atlas = new YardSheet();
const frames = [];
let offset;
// The floor samples the path at the current fraction of the
// measured service progress. All positions here are projected art pixels.
const { frames: parts } = JSON.parse(readFileSync(dir + 'parts.json', 'utf8'));
const tip = (rect) => -rect[5] - outlineRadius;
const flange = tip(engines[0]);
const heights = rockets[0].map(tip);
for (const engine of engines) assert.equal(tip(engine), flange, 'Unequal engine flange');
for (const model of rockets) assert.deepEqual(model.map(tip), heights, 'Unequal cone travel');
const tank = tip(parts[4][1]);
const bell = tip(parts[2][1]);
const { poses, idle, engine, rocket, stored } = assemblyPaths({ flange, heights, tank, bell, nose: tip(cone) });
assert.equal(engine.at(-1).pose, rocket[0].pose, 'Anvil moved between stages');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	offset = await page.evaluate(async () => (await import('/pallet-press.js')).offset);
	for (let step = 0; step < poses.length; step++) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-press.js')).pressFrame(args),
			poses[step],
		);
		const art = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(art, 6, 'Assembler ' + step));
		if (frames.length) assert.deepEqual(rect, frames[0], 'Rack registration changed');
		frames.push(rect);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(8 * frames[0][2]);
const json = JSON.stringify({ frames, poses, idle, offset, engine, rocket, stored }) + '\n';
if (process.argv.includes('--verify')) {
	const file = PNG.sync.read(readFileSync(image));
	assert.equal(file.width, sheet.width);
	assert.equal(file.height, sheet.height);
	assert.ok(file.data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(image, PNG.sync.write(sheet, { deflateStrategy: 0 }));
	writeFileSync(manifest, json);
}
