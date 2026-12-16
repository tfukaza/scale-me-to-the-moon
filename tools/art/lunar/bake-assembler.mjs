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
const { rockets, engines } = JSON.parse(readFileSync(dir + 'models.json', 'utf8'));
const atlas = new YardSheet();
const frames = [];
let offset;
// Load on separate carriers, raise the cone, then close on the guide.
const stops = [
	[17, 0, 49],
	[11, 13, 40],
];
for (const phase of [1, 2, 3, 5]) {
	const height = -rockets[0][phase][5];
	for (const model of rockets) assert.equal(-model[phase][5], height, 'Unequal cone travel');
	stops.push([0, 0, height, phase]);
}
// Release the seated model so its silhouette stays readable at rest.
stops.push([0, 0, 42, 5]);
const poses = stops.map((_, i) => [i === 6 ? 5 : Math.min(4, i), false]);
function centered(signal, stop) {
	poses.push([signal, true]);
	return stops.push(stop) - 1;
}
// The two-stroke bench first seats the shorter engine. Leave both the
// engine and its anvil in place while the cone feeder takes the next load.
const flange = -engines[0][5];
for (const engine of engines) assert.equal(-engine[5], flange, 'Unequal engine flange');
const approach = centered(3, [0, 0, flange + 10]);
const contact = centered(4, [0, 0, flange]);
const transfer = centered(1, [22, 11, 40]);
const engine = [0, 1, approach, contact, approach, transfer];
const rocket = [transfer, centered(1, [12, 19, 39])];
for (const i of [2, 4, 5, 6]) rocket.push(centered(poses[i][0], stops[i]));
assert.equal(engine.at(-1), rocket[0], 'Anvil moved between stages');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	offset = await page.evaluate(async () => (await import('/pallet-assembler.js')).offset);
	for (let step = 0; step < stops.length; step++) {
		const [pose, feeder] = poses[step];
		const data = await page.evaluate(
			async (args) => (await import('/pallet-assembler.js')).assemblerFrame(...args),
			[pose, stops[step], feeder],
		);
		const art = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(art, 6, 'Assembler ' + step));
		if (frames.length) assert.deepEqual(rect, frames[0], 'Rack registration changed');
		frames.push(rect);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(3 * frames[0][2]);
const json = JSON.stringify({ frames, stops, offset, engine, rocket }) + '\n';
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
