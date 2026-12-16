import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/pallet-intake-rack.png';
const sheet = new PNG({ width: 112 * 11, height: 80 * 2 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const frames = [];
	for (const blocked of [false, true]) {
		let column = 0;
		for (const count of [0, 2, 6]) {
			for (let n = 0; n <= count; n++) {
				const frame = await stableFrame(
					page,
					(args) => import('/pallet-intake-rack.js').then((m) => m.rackFrame(...args)),
					[count, n, blocked],
					'Intake rack ' + count + '/' + n,
				);
				assert(!frames.some((f) => f.equals(frame.data)), 'Duplicate rack pose');
				frames.push(frame.data);
				PNG.bitblt(frame, sheet, 0, 0, 112, 80, 112 * column++, blocked ? 80 : 0);
			}
		}
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) assert(PNG.sync.read(readFileSync(file)).data.equals(sheet.data));
else writeFileSync(file, PNG.sync.write(sheet));
