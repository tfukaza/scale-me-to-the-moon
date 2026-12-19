import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/provider-gauge.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const steps = 12;
	const sheet = new PNG({ width: steps * 56, height: 192 });
	for (let limit = 1; limit <= 3; limit++) {
		let previous;
		for (let step = 0; step <= limit; step++) {
			const pose = await stableFrame(page, async args => (await import('/provider-gauge.js')).gauge(...args),
				[limit, step, 0], 'Provider ' + limit + '/' + step);
			if (previous) {
				let raised = 0;
				for (let i = 3; i < pose.data.length; i += 4)
					if (pose.data[i] > previous[i]) raised++;
				assert.ok(raised >= 8, 'Hidden piston ' + step);
			}
			previous = pose.data;
			PNG.bitblt(pose, sheet, 0, 0, 56, 48, step * 56, (limit - 1) * 48);
		}
	}
	// Retry can outlast saturation. The front rail carries a separate flag
	// that can keep moving after the last piston drops.
	let idle;
	for (let ticks = 0; ticks <= steps; ticks++) {
		const pose = await stableFrame(page, async args => (await import('/provider-gauge.js')).gauge(...args),
			[3, 0, ticks / steps], 'Backoff flag ' + ticks);
		if (ticks === 0) idle = pose.data;
		else {
			for (let i = 0; i < idle.length; i += 4) {
				if (pose.data.readUInt32LE(i) === idle.readUInt32LE(i)) pose.data.writeUInt32LE(0, i);
				else assert.equal(pose.data[i + 3], 255, 'Retry flag reveals missing metal');
			}
			PNG.bitblt(pose, sheet, 0, 0, 56, 48, (ticks - 1) * 56, 144);
		}
	}
	if (process.argv.includes('--verify')) {
		const saved = PNG.sync.read(readFileSync(file));
		assert.equal(saved.width, sheet.width);
		assert.equal(saved.height, sheet.height);
		assert(saved.data.equals(sheet.data), 'Provider atlas changed');
	} else writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
