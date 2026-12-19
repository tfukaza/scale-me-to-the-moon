import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);
const width = 88, height = 64, scale = 8, sizes = 6;
const faces = ['right', 'bottom', 'left', 'top'];
const sheet = new PNG({ width: width * faces.length, height: height * sizes });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (let size = 0; size < sizes; size++) for (const [column, face] of faces.entries()) {
		const data = await page.evaluate(async args => (await import('/jacks.js')).underpass(args), { face, size, scale });
		const frame = raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, 'underpass ' + face);
		assert.ok(frame.data.some((value, i) => i % 4 === 3 && value > 0), 'Missing sleeve');
		PNG.bitblt(frame, sheet, 0, 0, width, height, column * width, size * height);
	}
	const output = new URL('../../../app/static/ethernet-underpass.png', import.meta.url);
	const pixels = PNG.sync.write(sheet);
	if (process.argv.includes('--verify')) assert.deepEqual(readFileSync(output), pixels);
	else writeFileSync(output, pixels);
} finally {
	await browser.close();
}
