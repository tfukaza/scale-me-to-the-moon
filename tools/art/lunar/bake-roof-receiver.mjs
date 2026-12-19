import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/roof-receiver.png';
const sides = ['right', 'bottom', 'left', 'top'];
const size = 40, scale = 8;
const sheet = new PNG({ width: size * sides.length, height: size });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [side, name] of sides.entries()) {
		const raw = await page.evaluate(async args =>
			(await import('/roof-receiver.js')).receiverFrame(...args), [side, size, scale]);
		const tile = raster(PNG.sync.read(Buffer.from(raw, 'base64')), scale, name);
		assert.ok(tile.data[(size / 2 * size + size / 2) * 4 + 3], name + ' has no seat at the cable origin');
		PNG.bitblt(tile, sheet, 0, 0, size, size, side * size, 0);
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(file));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert.ok(saved.data.equals(sheet.data), 'Roof receiver atlas changed');
} else {
	writeFileSync(file, PNG.sync.write(sheet));
}
