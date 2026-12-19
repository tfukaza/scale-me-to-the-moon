import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/worker-collet.png';
const sheet = new PNG({width: 240, height: 52});
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	for (let k = 0; k < 5; k++) {
		const pose = await stableFrame(page, async args =>
			(await import('/worker-collet.js')).workerCollet(...args), [k], 'Fin gauge ' + k);
		PNG.bitblt(pose, sheet, 0, 0, 48, 52, k * 48, 0);
	}
	if (process.argv.includes('--verify')) {
		const baked = PNG.sync.read(readFileSync(file));
		assert(baked.width === sheet.width && baked.height === sheet.height && baked.data.equals(sheet.data));
	} else writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
