import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
// All Node.js banks share one cabinet. The optical worker has a separate
// mechanism that fits the same lease and footprint.
const renderer = process.argv.includes('--renderer');
assert(!(renderer && process.argv.includes('--api')), 'Choose either --renderer or --api');
const file = '../../../app/static/machines/' + (renderer ? 'renderer-host' : 'api-host') + '.png';
const poses = { disabled: 1, empty: 1, warm: 1, ready: 1, offline: 1, unavailable: 1,
	starting: 6, warming: 6, busy: 12, overload: 12 };

// At the interior of a touching bank, two adjacent near hosts and one
// directly ahead can hide the lower case. Both reserved shoes and the
// moving mechanism must remain readable through the worst combined mask.
function verifyBank(sheet) {
	const pixel = (frame, x, y) => sheet.data.readUInt32BE(4 * (
		(Math.floor(frame / 14) * 48 + y) * sheet.width + (frame % 14) * 48 + x));
	const hidden = new Set();
	for (let i = 0; i < 84; i++) {
		for (let y = 0; y < 34; y++) for (let x = 0; x < 48; x++) {
			if (!(pixel(i, x, y) & 255)) continue;
			hidden.add((y + 14) * 48 + (x + 24) % 48);
			hidden.add((y + 28) * 48 + x);
		}
	}
	for (let i = 0; i < 42; i++) {
		const pins = [0, 0];
		let changed = 0;
		for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
			if (hidden.has(y * 48 + x)) continue;
			const normal = pixel(i, x, y), booked = pixel(i + 42, x, y);
			if (normal !== booked && (booked >>> 24) > 175 && (booked >>> 16 & 255) > 100 &&
				(booked >>> 8 & 255) < 170) pins[Number(x >= 24)]++;
			if (i && normal !== pixel(i - 1, x, y)) changed++;
		}
		assert(pins[0] >= 16 && pins[1] >= 16, 'Hidden retainer at pose ' + i);
		if (i) assert(changed >= 24, 'Indistinct host pose ' + i);
	}
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const sheet = new PNG({ width: 14 * 48, height: 6 * 48 });
	let index = 0;
	for (const reserved of [false, true]) {
		for (const [phase, frames] of Object.entries(poses)) {
			for (let step = 0; step < frames; step++) {
				const pose = await stableFrame(page, async ([phase, reserved, step, renderer, reverse]) =>
					(await import('/scale-host.js')).scaleHost(phase, reserved, step, reverse, renderer),
					[phase, reserved, step, renderer], 'Host ' + phase + '/' + step);
				PNG.bitblt(pose, sheet, 0, 0, 48, 48, (index % 14) * 48, Math.floor(index / 14) * 48);
				index++;
			}
		}
	}
	assert.equal(index, 84);
	if (process.argv.includes('--verify')) {
		verifyBank(sheet);
		const saved = PNG.sync.read(readFileSync(file));
		assert.equal(saved.width, sheet.width);
		assert.equal(saved.height, sheet.height);
		assert(saved.data.equals(sheet.data), 'Host atlas changed');
	} else writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
