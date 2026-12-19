import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/pod-switches.png';
const controls = ['hardware', 'purchase', 'toleration', 'spread', 'autoscale', 'transfer'];
const width = 48, height = 44;
const sheet = new PNG({ width: 4 * width, height: 5 * height });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const poses = [];
	for (const [track, control] of controls.entries()) {
		const row = track > 3 ? track - 1 : track;
		for (let pose = 0; pose < (row === 3 ? 2 : 4); pose++) {
			const col = track === 4 ? pose + 2 : pose;
			const on = !!(pose & 1), blocked = pose >= 2;
			const tile = await stableFrame(page,
				async args => (await import('/pod-switches.js')).switchFrame(...args),
				[control, on, blocked], 'Pod switch ' + control + '/' + col);
			assert(!poses.some(data => data.equals(tile.data)), 'Indistinguishable switch pose');
			assert(tile.data[4 * (27 * width + 24) + 3], 'Missing contact at the seat');
			poses.push(tile.data);
			PNG.bitblt(tile, sheet, 0, 0, width, height, col * width, row * height);
		}
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(file));
	assert(saved.width === sheet.width && saved.height === sheet.height && saved.data.equals(sheet.data),
		'Pod switch sheet needs rebuilding');
} else {
	writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
}
