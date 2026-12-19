import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/screening-booth.png';
const manifest = '../../../app/src/lib/pallet/works/screening-booth.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let sheet, register;
try {
	const page = await artStudio(browser);
	register = await page.evaluate(async () => (await import('/screening-booth.js')).boothRegister);
	const { width, height, columns, loadFrames, filmFrames } = register;
	const count = 1 + loadFrames + filmFrames;
	sheet = new PNG({ width: columns * width, height: Math.ceil(count / columns) * height });
	const poses = [];
	for (let pose = 0; pose < count; pose++) {
		const tile = await stableFrame(page,
			async args => (await import('/screening-booth.js')).boothFrame(...args),
			[pose], 'Screening booth ' + pose);
		assert(!poses.some(data => data.equals(tile.data)), 'Duplicate film frame');
		poses.push(tile.data);
		PNG.bitblt(tile, sheet, 0, 0, width, height, pose % columns * width, Math.floor(pose / columns) * height);
	}
} finally {
	await browser.close();
}
if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(file));
	assert(saved.width === sheet.width && saved.height === sheet.height && saved.data.equals(sheet.data),
		'Screening booth sheet needs rebuilding');
	assert.equal(readFileSync(manifest, 'utf8'), JSON.stringify(register) + '\n');
} else {
	writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
	writeFileSync(manifest, JSON.stringify(register) + '\n');
}
