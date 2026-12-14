import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, bayer } from './studio.mjs';
import { raster } from './raster.mjs';
import { out } from './release-catalog.mjs';

// artStudio serves the lunar modules from the working directory.
process.chdir(import.meta.dirname);
const file = out + 'handoff.png';
const count = 24,
	cell = 40,
	scale = 8;
const size = { width: cell * count, height: 2 * cell };

async function bake() {
	const sheet = new PNG(size);
	const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
	try {
		const page = await artStudio(browser);
		async function render(frame, mask) {
			const data = await page.evaluate(
				async (args) => (await import('/handoff.js')).handoff(...args),
				[frame, mask, scale],
			);
			return PNG.sync.read(Buffer.from(data, 'base64'));
		}
		for (let i = 0; i < count; i++) {
			const src = raster(await render(i, false), scale, 'handoff ' + i);
			const mask = await render(i, true);
			PNG.bitblt(src, sheet, 0, 0, cell, cell, i * cell, 0);
			for (let y = 0; y < cell; y++)
				for (let x = 0; x < cell; x++) {
					if (!src.data[(y * cell + x) * 4 + 3]) continue;
					let hits = 0,
						light = 0;
					for (let dy = 0; dy < scale; dy++)
						for (let dx = 0; dx < scale; dx++) {
							const value = mask.data[((y * scale + dy) * mask.width + x * scale + dx) * 4];
							if (value) {
								hits++;
								light += value;
							}
						}
					const d = bayer[(y % 4) * 4 + (x % 4)] * 2 - 15;
					const tint = hits < (scale * scale) / 2 ? 0 : Math.min(255, Math.round((light / hits + d) / 32) * 32);
					sheet.data.set([tint, tint, tint, 255], ((cell + y) * sheet.width + i * cell + x) * 4);
				}
		}
	} finally {
		await browser.close();
	}
	return sheet;
}

function verify(sheet) {
	assert.equal(sheet.width, size.width);
	assert.equal(sheet.height, size.height);
	const pad = PNG.sync.read(readFileSync(out + 'foundation.png'));
	const tape = [],
		tops = [];
	for (let i = 0; i < count; i++) {
		const bottom = new Int16Array(cell).fill(-1);
		let visible = 0,
			band = 0,
			top = cell;
		for (let y = 0; y < cell; y++)
			for (let x = 0; x < cell; x++) {
				const p = (y * sheet.width + i * cell + x) * 4,
					mask = p + 4 * sheet.width * cell;
				assert.equal(sheet.data[p + 3], sheet.data[mask + 3], 'tape alignment');
				assert.equal(sheet.data[mask], sheet.data[mask + 1]);
				assert.equal(sheet.data[mask], sheet.data[mask + 2]);
				if (sheet.data[p + 3]) {
					assert(x && x !== cell - 1 && y && y !== cell - 1, 'clipped frame ' + i);
					bottom[x] = y;
					visible++;
				}
				if (sheet.data[mask]) {
					assert(sheet.data[p + 3], 'tape outside parcel in frame ' + i);
					band++;
					top = Math.min(top, y);
				}
			}
		// The lower contour has to stand on the pad in both mounting
		// positions. The second clears the elephant's travelling drawer.
		for (const [dx, dy] of [
			[0, 0],
			[-20, -12],
		]) {
			for (const [x, y] of bottom.entries()) {
				if (y < 0) continue;
				const u = 80 - 52 + dx + x,
					v = 110 - 16 - 12 + dy + y;
				assert(pad.data[(v * pad.width + u) * 4 + 3], 'unsupported column ' + x + ' in frame ' + i);
			}
		}
		assert(visible, 'empty handoff frame ' + i);
		assert.equal(band > 0, i >= 4 && i <= 22, 'parcel visibility in frame ' + i);
		tape.push(band);
		tops.push(top);
	}
	// The same top edge must rise and descend through intermediate poses.
	for (let i = 5; i <= 9; i++) {
		const rise = tops[i - 1] - tops[i];
		assert(rise > 0 && rise <= 5, 'discontinuous lift in frame ' + i);
		assert.equal(tops[i], tops[26 - i], 'return path drift');
	}
	assert(tape[4] < tape[5] && tape[5] < tape[9], 'missing partial reveal at the lip');
	assert(tape[14] < tape[13] && tape[13] < tape[12], 'die must occlude the tape as it stamps');
	assert.equal(tape[9], tape[17], 'stamp did not retract');
	console.log('Verified 24 handoff poses, both mount positions, lift continuity and tape occlusion.');
}

const checking = process.argv.includes('--verify');
const image = checking ? PNG.sync.read(readFileSync(file)) : await bake();
verify(image);
if (!checking) writeFileSync(file, PNG.sync.write(image));
