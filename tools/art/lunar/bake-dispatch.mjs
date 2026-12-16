import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-dispatch.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
// The first six rows are the shared broker painter's 3 simultaneous-action
// strips. The following four rows carry the 24-step worker elevator stroke.
// The final two rows change the incoming band only, up to the die strike.
const sheet = new PNG({ width: 960, height: 1920 });
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 72; i++) {
		const name =
			i >= 60 ? 'express' : i >= 36 ? 'celery' : ['rabbitIn', 'rabbitOut', 'rabbitmq'][Math.floor(i / 12)];
		const step = i >= 60 ? i - 59 : i >= 36 ? i - 36 : (i % 12) + 1;
		const src = await stableFrame(
			page,
			async (args) => (await import('/pallet-dispatch.js')).dispatchFrame(...args),
			[name, step],
			name + ' ' + step,
			i >= 36 && step <= 12,
		);
		PNG.bitblt(src, sheet, 0, 0, 160, 160, (i % 6) * 160, Math.floor(i / 6) * 160);
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
else writeFileSync(path, PNG.sync.write(sheet));
