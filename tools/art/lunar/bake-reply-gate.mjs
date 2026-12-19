import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/reply-gate.webp';
// Columns 1–3 latch immediately at review. As the lift drops the
// cylinder returns through columns 7–9, then 4–6, before going dark.
const states = [{ state: 'idle', rise: 0 }];
for (const rise of [3, 1, 2]) {
	for (const state of ['kept', 'rejected', 'full']) states.push({ state, rise });
}
const width = 104, height = 80;
const sheet = new PNG({ width: width * states.length, height: height * 16 });
const verify = process.argv.includes('--verify');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function draw(mask, drive, pose, state) {
		const facing = mask ? (Math.log2(mask & -mask) + 2) % 4 : 0;
		const raw = await page.evaluate(async args =>
			(await import('/module-grid.js')).moduleFrame(...args), ['reply', facing, mask, drive, pose, state]);
		return raster(PNG.sync.read(Buffer.from(raw, 'base64')), 4, 'Reply ' + (state?.state ?? 'base'));
	}
	for (let mask = 0; mask < 16; mask++) {
		// The bulb of the unmodified Reply changes colour at the bottom
		// of the stroke. Cover its entire footprint, including any pixels
		// that coincide with the new glass at just one end of the travel.
		const up = await draw(mask, 'tool', -1);
		const down = await draw(mask, 'tool', 3);
		for (const [index, state] of states.entries()) {
			const tile = await draw(mask, 'tool', -1, state);
			const lowered = await draw(mask, 'tool', 3, state);
			for (let i = 0; i < tile.data.length; i += 4) {
				const a = tile.data.readUInt32LE(i), b = lowered.data.readUInt32LE(i);
				if (a === up.data.readUInt32LE(i) && b === down.data.readUInt32LE(i)) tile.data.writeUInt32LE(0, i);
				else {
					assert.equal(tile.data[i + 3], 255, 'Uncovered surface');
					assert.equal(a, b, 'Reply gate covers moving lift');
				}
			}
			PNG.bitblt(tile, sheet, 0, 0, width, height, index * width, mask * height);
		}
		if (!verify) continue;
		const drives = ['tool'];
		for (let i = 0; i < 4; i++) if (mask & (1 << i)) drives.push('belt' + i);
		for (const drive of drives) for (let pose = 0; pose < 4; pose++) {
			const base = await draw(mask, drive, pose);
			for (const [index, state] of states.entries()) {
				const tile = await draw(mask, drive, pose, state);
				const saved = new PNG({ width, height });
				PNG.bitblt(sheet, saved, index * width, mask * height, width, height, 0, 0);
				for (let i = 0; i < saved.data.length; i += 4) {
					if (!saved.data[i + 3]) saved.data.writeUInt32LE(base.data.readUInt32LE(i), i);
				}
				assert(tile.data.equals(saved.data), 'Reply gate overlaps drive ' + [mask, drive, pose, state.state, state.rise]);
			}
		}
	}
} finally {
	await browser.close();
}
const data = execFileSync('cwebp', ['-quiet', '-lossless', '-m', '6', '-o', '-', '--', '-'], {
	input: PNG.sync.write(sheet),
});
if (verify) assert(readFileSync(file).equals(data), 'Reply gate changed');
else writeFileSync(file, data);
