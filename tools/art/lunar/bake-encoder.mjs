// Rebuild the orthographic encoder from source. The two result sockets
// share one mounting plane. A depth check runs before dither and cropping.
import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-encoder.png';
const manifest = '../../../app/src/lib/pallet/works/encoder.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
const layers = {};
try {
	const page = await artStudio(browser);
	for (const [id, count] of Object.entries({
		body: 3,
		transport: 13,
		shoe: 12,
		lip: 1,
		out: 6,
		cap: 4,
		ports: 16,
		drawer: 8,
	})) {
		const row = (frames[id] = []);
		const native = (layers[id] = []);
		for (let i = 0; i < count; i++) {
			const cell = await stableFrame(
				page,
				(args) => import('/pallet-encoder.js').then((m) => m.encodeFrame(...args)),
				[id, i],
				id + ' ' + i,
			);
			native.push(cell);
			row.push(atlas.add(cell));
		}
	}
} finally {
	await browser.close();
}

// Check the same registered layers the floor uses, before the packer trims
// them. A carton covers its bed, passes under the shutter and behind the lip.
function overlap(layer, mask) {
	let count = 0;
	for (let i = 3; i < layer.data.length; i += 4) if (layer.data[i] && mask.data[i]) count++;
	return count;
}
for (const [i, shoe] of layers.shoe.entries()) {
	const total = overlap(shoe, shoe);
	const edge = overlap(shoe, layers.lip[0]);
	const head = overlap(shoe, layers.transport[i + 1]);
	assert.ok(overlap(shoe, layers.body[2]) > total / 2, 'Detached carriage at ' + i);
	assert.ok(edge > 40 && (edge + head) * 2 < total, 'Carriage occlusion at ' + i);
	if (i === 5) assert.ok(head > 120, 'Shutter missed the load');
}
for (const lift of layers.out) {
	const hidden = overlap(lift, layers.cap[0]);
	assert.ok(hidden > 80 && hidden * 2 < overlap(lift, lift), 'Output seat overlap');
}
const sheet = atlas.pack(512);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
