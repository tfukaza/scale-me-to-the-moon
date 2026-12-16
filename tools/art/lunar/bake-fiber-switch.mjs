import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/fiber-switch.png';
const sheet = new PNG({ width: 256, height: 64 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 4; i++) {
		const frame = await stableFrame(page,
			args => import('/fiber-switch.js').then(m => m.switchFrame(...args)), [i], 'Switch ' + i);
		PNG.bitblt(frame, sheet, 0, 0, 64, 64, i * 64, 0);
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) assert(PNG.sync.read(readFileSync(file)).data.equals(sheet.data));
else writeFileSync(file, PNG.sync.write(sheet));
