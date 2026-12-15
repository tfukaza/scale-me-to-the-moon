// Regenerate the two-bay Node.js foundry sheet with node bake-platform.mjs.
// --verify checks registration, clipping, motion and the checked-in pixels.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, enamel, nearest } from './studio.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-platform.png';
const stockPath = '../../../app/static/machines/pallet-platform-stock.png';
const stock = new PNG({ width: 240, height: 44 });
const atlas = new PNG({ width: 480, height: 1088 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function bake(row, phase, x, y, w, h, ox, oy, sheet = atlas, size = 1, route = 'both') {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-platform.js')).platformFrame(...args),
			[row, phase, w, h, ox, oy, size, route],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		const frame = raster(src, 6, 'Node.js platform ' + row + '/' + phase);
		PNG.bitblt(frame, sheet, 0, 0, w, h, x, y);
		return frame.data;
	}
	await bake('base', 0, 0, 0, 256, 160, 128, 76);
	await bake('lock', 0, 304, 96, 48, 48, 24, 24);
	dim(0, 0, 256, 160, 0, 640);
	for (let i = 0; i < 2; ++i) await bake('inlet', i, 256 + i * 20, 96, 20, 20, 10, 10);
	for (let i = 0; i < 7; ++i)
		await bake('return', i - 1, 256 + (i % 4) * 48, Math.floor(i / 4) * 48, 48, 48, 24, 32);
	for (const [i, row] of ['filter', 'assemble', 'store', 'clone', 'echo'].entries()) {
		await bake(row, 0, i * 40, 0, 40, 44, 20, 34, stock, 0.5);
		const frames = [];
		for (let phase = 0; phase <= 5; ++phase) {
			const pixels = await bake(row, phase, 80 * phase, 160 + 96 * i, 80, 96, 40, 72);
			assert.ok(!frames.some((f) => pixels.equals(f)), row + ' missing stroke ' + phase);
			frames.push(pixels);
			if (!phase) maintenance(row, i, pixels, 0, 160 + i * 96);
		}
	}
	// Keep the old mount registration and atlas offsets. Only the six
	// router frames vary with the actual A, B or simultaneous A+B dispatch.
	await bake('router', 0, 200, 0, 40, 44, 20, 34, stock, 0.5);
	// This spare cell next to the printer holds the two folded contacts.
	const parked = await bake('router', 0, 400, 48, 80, 96, 40, 72, atlas, 1, 'unwired');
	maintenance('router', 5, parked, 400, 48);
	const branches = [parked];
	assert.ok(!receiver(parked, 7) && !receiver(parked, 51), 'Unwired switch still engaged');
	for (const [i, route] of ['a', 'b', 'both'].entries()) {
		let idle;
		for (let phase = 0; phase < 6; phase++) {
			const pixels = await bake('router', phase, phase * 80, 800 + i * 96, 80, 96, 40, 72, atlas, 1, route);
			assert.ok(!branches.some((f) => pixels.equals(f)), 'Missing switch pose ' + route + '/' + phase);
			// A lamp alone cannot demonstrate which output is connected.
			if (!phase) idle = pixels;
			for (const [side, x] of [
				['a', 7],
				['b', 51],
			]) {
				const raised = route === 'both' || route === side;
				assert.equal(receiver(pixels, x), raised, 'Wrong receiver for ' + route);
				if (phase > 0) assert.equal(moved(pixels, idle, x), raised, 'Wrong arm moved for ' + route);
			}
			branches.push(pixels);
		}
	}
} finally {
	await browser.close();
}
for (const [file, sheet] of [
	[path, atlas],
	[stockPath, stock],
]) {
	if (process.argv.includes('--verify')) {
		const actual = PNG.sync.read(readFileSync(file));
		assert.equal(actual.width, sheet.width);
		assert.equal(actual.height, sheet.height);
		assert.ok(sheet.data.equals(actual.data));
	} else writeFileSync(file, PNG.sync.write(sheet, { deflateStrategy: 0 }));
}

// Opaque maintenance masks keep the floor from showing through stacked
// sprites. Only the resting layers need the dim lighting treatment.
function dim(sx, sy, w, h, dx, dy) {
	const shadow = new Map();
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const a = 4 * (sx + x + (sy + y) * atlas.width);
			if (!atlas.data[a + 3]) continue;
			const id = atlas.data.readUInt32BE(a);
			if (!shadow.has(id)) {
				const [r, g, b] = atlas.data.subarray(a, a + 3);
				const l = (r + g + b) / 12;
				shadow.set(id, nearest([r * 0.22 + l + 7, g * 0.22 + l + 11, b * 0.22 + l + 18], enamel, 0));
			}
			atlas.data.set(shadow.get(id), 4 * (dx + x + (dy + y) * atlas.width));
		}
}

// The resting pose has a tighter crop than the full stroke.
function maintenance(row, i, pixels, sx, sy) {
	for (let y = 0; y < 96; y++)
		for (let x = 0; x < 80; x++) {
			if (pixels[4 * (y * 80 + x) + 3])
				assert.ok(x >= 4 && x < 76 && y >= 9 && y < 89, row + ' clipped in maintenance');
		}
	dim(sx + 4, sy + 9, 72, 80, 256 + (i % 3) * 72, 640 + Math.floor(i / 3) * 80);
}

// A seated outlet clears the top of a retracted outlet by several pixels.
// Sample each collar away from the shared input and the illuminated plinth.
function receiver(pixels, x) {
	for (let y = 8; y < 26; y++) for (let j = x; j < x + 22; j++) if (pixels[4 * (80 * y + j) + 3]) return true;
	return false;
}
function moved(pixels, idle, x) {
	for (let y = 8; y < 33; y++) {
		const start = 4 * (80 * y + x);
		if (!pixels.subarray(start, start + 88).equals(idle.subarray(start, start + 88))) return true;
	}
	return false;
}
