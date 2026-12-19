import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { raster } from './raster.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/intake-shutters.png';
const width = 56, height = 64, scale = 6;
const sheet = new PNG({ width: 8 * width, height: 10 * height });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

try {
	const page = await artStudio(browser);
	for (let column = 0; column < 8; column++) {
		const dir = column % 4, side = column < 4 ? 1 : -1;
		const settled = [];
		for (let step = 0; step <= 9; step++) {
			const detail = `Intake shutters ${column}/${step}`;
			const encoded = await page.evaluate(async args =>
				(await import('/roof-intake-shutters.js')).roofShutterFrame(...args), [dir, side, step, scale]);
			const frame = raster(PNG.sync.read(Buffer.from(encoded, 'base64')), scale, detail);
			if (step % 3 === 0) {
				assert(!settled.some(rest => rest.equals(frame.data)), detail + ' duplicates a settled count');
				settled.push(frame.data);
			}
			PNG.bitblt(frame, sheet, 0, 0, width, height, column * width, step * height);
		}
	}
} finally {
	await browser.close();
}

if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(file));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert(saved.data.equals(sheet.data), 'Intake shutter poses changed');
} else writeFileSync(file, PNG.sync.write(sheet));
