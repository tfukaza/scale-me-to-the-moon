import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const target = '../../../app/static/machines/pod-memory.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const sheet = new PNG({ width: 11 * 78, height: 65 });
	let previous;
	// Keep the three original RAM stops at the front, followed by
	// four retention settings each with the clip open and engaged.
	for (let stop = 0; stop < 11; stop++) {
		const frame = await stableFrame(
			page,
			async ([i, reverse]) =>
				(await import('/pod-memory.js')).memoryFrame(i < 3 ? i : ((i - 3) % 4) - 1, reverse, i >= 3, i >= 7),
			[stop],
			'RAM stop ' + stop,
		);
		assert.equal(frame.width, 78);
		assert.equal(frame.height, 65);
		assert(!previous?.equals(frame.data));
		PNG.bitblt(frame, sheet, 0, 0, 78, 65, stop * 78, 0);
		previous = frame.data;
	}
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(target)).data.equals(sheet.data), 'Rebake the RAM cassette');
	} else writeFileSync(target, PNG.sync.write(sheet));
} finally {
	await browser.close();
}
