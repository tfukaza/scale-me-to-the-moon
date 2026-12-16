import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';
import { outlineRadius } from './cargo-outline.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-press.png';
const manifest = '../../../app/src/lib/pallet/works/press.json';
const atlas = new YardSheet();
const frames = [];
const { seated, turns } = JSON.parse(readFileSync('../../../app/src/lib/pallet/works/joints.json'));
const contact = -seated[0][0][5] - outlineRadius;
const turn = turns[0].length - 1;
const clearance = 10;
const travel = [];
const stops = [];
let offset;

function pose(signal, gap, rise, flip, height = 49, latch, distance = -1, left = gap) {
	travel.push({ signal, ram: height, left, right: gap, rise, latch });
	return stops.push({ gap, rise, flip, distance }) - 1;
}

// Leave room for the plug under the tank until both carriers are centred.
// The loose tank rides 16 projected pixels lower than the seated tank.
const accepted = [], rejected = [];
const lift = 16 + clearance;
for (let rise = 0; rise <= lift; rise++) {
	const gap = 18 - Math.round(6 * rise / lift);
	const shot = pose(rise ? 1 : 0, gap, rise, Math.min(turn, rise));
	accepted.push(shot);
	rejected.push(shot);
}
for (let gap = 11; gap > 0; gap--) accepted.push(pose(2, gap, lift, turn));

// Catch the upper half, pull the shoe clear, seat the two pieces, release.
// The valve height is measured at the metal, excluding the soft outline.
for (let tick = 0; tick <= 42; tick++) {
	const distance = Math.min(clearance, Math.max(0, 21 - tick));
	const stroke = Math.max(contact + distance, 49 - tick, contact + tick - 28);
	const rise = Math.min(lift, 42 - tick);
	accepted.push(pose(distance ? 3 : 5, 0, rise, turn, stroke, undefined, distance, Math.min(18, tick)));
}

// A mismatch backs both carriers out. The stop stays between the two
// keys after the spring has settled, with no reversal into the load.
for (let tick = 1; tick <= 42; tick++) {
	const gap = Math.min(18, 12 + Math.ceil(tick / 3));
	const rise = Math.min(lift, 42 - tick);
	const latch = tick < 4 ? undefined : Math.min(tick, 23, Math.max(18, 46 - tick));
	rejected.push(pose(latch ? 6 : 1, gap, rise, Math.min(turn, rise), 49, latch));
}
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	offset = await page.evaluate(async () => (await import('/pallet-press.js')).offset);
	for (const [phase, step] of travel.entries()) {
		const data = await page.evaluate(async (args) => (await import('/pallet-press.js')).pressFrame(args), step);
		const art = PNG.sync.read(Buffer.from(data, 'base64'));
		const rect = atlas.add(raster(art, 6, 'Press ' + phase));
		if (frames.length) assert.deepEqual(rect, frames[0], 'Rack registration changed');
		frames.push(rect);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(12 * frames[0][2]);
const json = JSON.stringify({ frames, stops, offset, accepted, rejected }) + '\n';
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
