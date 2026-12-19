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
	frames.mounts = await page.evaluate(() => import('/pallet-encoder.js').then((m) => m.encoderMounts()));
	for (const [id, count] of Object.entries({
		body: 3,
		transport: 13,
		shoe: 12,
		transfer: 13,
		locker: 6,
		lip: 1,
		out: 6,
		cap: 4,
		ports: 24,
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
// Composite only in this validation copy, never in the shipped machine.
// Only solid paint counts towards clearances. The soft rim can cross a lip.
const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
function loaded(layer, [dx, dy], sx) {
	const copy = new PNG({ width: layer.width, height: layer.height });
	layer.data.copy(copy.data);
	for (let y = 0; y < 36; y++) for (let x = 0; x < 44; x++) {
		if (cargo.data[4 * (sx + x + (224 + y) * cargo.width) + 3] !== 255) continue;
		const p = 80 + dx + x - 22 + (122 + dy + y - 28) * copy.width;
		copy.data[4 * p + 3] = 255;
	}
	return copy;
}
assert.deepEqual(frames.mounts.feed[0], frames.mounts.input.at(-1), 'Transfer misses the last stop');
assert(layers.transfer[0].data.equals(layers.shoe.at(-1).data), 'Transfer changes the carriage');
for (const sx of [0, 132]) {
	for (const [i, shoe] of layers.shoe.entries()) {
		const load = loaded(shoe, frames.mounts.input[i], sx);
		const total = overlap(load, load);
		const edge = overlap(load, layers.lip[0]);
		const head = overlap(load, layers.transport[i + 1]);
		assert.ok(overlap(shoe, layers.body[2]) > overlap(shoe, shoe) / 2, 'Detached carriage at ' + i);
		assert.ok(edge > 40 && (edge + head) * 2 < total, 'Carriage occlusion at ' + i);
		if (i === 5) assert.ok(head > 90, 'Shutter missed the load');
	}
	for (const [i, lift] of layers.out.entries()) {
		const shelf = i ? loaded(lift, frames.mounts.output[i], sx) : lift;
		const hidden = overlap(shelf, layers.cap[0]);
		assert.ok(hidden > 80 && hidden * 2 < overlap(shelf, shelf), 'Output seat overlap');
	}
}
const sheet = atlas.pack(512);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
