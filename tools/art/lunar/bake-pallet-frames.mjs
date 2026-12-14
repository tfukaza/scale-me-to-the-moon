import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
process.chdir(import.meta.dirname);
const sheet = new PNG({ width: 1120, height: 224 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 7; i++) {
		const data = await page.evaluate(async (index) => (await import('/pallet-frames.js')).frames(index), i);
		const cell = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'pallet bay ' + i);
		PNG.bitblt(cell, sheet, 0, 0, 160, 224, i * 160, 0);
	}
} finally {
	await browser.close();
}
writeFileSync('../../../app/static/machines/pallet-frames.png', PNG.sync.write(sheet));
