import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/owner-drive.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const sheet = new PNG({ width: 36 * 9, height: 48 * 4 + 72 });
try {
	const page = await artStudio(browser);
	const poses = [];
	for (let row = 0; row < 4; row++) {
		for (let frame = 0; frame < 9; frame++) {
			const tile = await stableFrame(page,
				async args => (await import('/owner-drive.js')).driveFrame(...args),
				[row >= 2, row % 2, frame], 'Disk ' + row + '/' + frame);
			assert(!poses.some(p => p.equals(tile.data)), 'Duplicate disk pose');
			poses.push(tile.data);
			PNG.bitblt(tile, sheet, 0, 0, 36, 48, frame * 36, row * 48);
		}
	}
	const seat = await stableFrame(page, async args => (await import('/owner-drive.js')).socketFrame(...args), [], 'Disk socket');
	PNG.bitblt(seat, sheet, 0, 0, 96, 72, 0, 48 * 4);
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) {
	assert.deepEqual(PNG.sync.read(readFileSync(file)).data, sheet.data);
} else {
	writeFileSync(file, PNG.sync.write(sheet));
}
