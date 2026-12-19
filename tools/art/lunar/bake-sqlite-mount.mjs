import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/sqlite-mount.png';
const manifest = '../../../app/src/lib/pallet/sqlite-mount.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const pivot = await page.evaluate(async () => (await import('/sqlite-mount.js')).pivot);
	const pack = new YardSheet();
	const frames = { rise: 11 };
	for (const mode of ['idle', 'read', 'write']) {
		const strip = frames[mode] = [];
		const heights = await page.evaluate(async mode => (await import('/sqlite-mount.js')).fileStroke(mode), mode);
		for (const [step, drop] of heights.entries()) {
			const image = await stableFrame(page, async args =>
				(await import('/sqlite-mount.js')).sqliteMount(...args), [mode, step], mode + ' ' + step);
			for (let x = -12; x < 12; x++) {
				const edge = Math.round((12 - Math.abs(x + 0.5)) * 7 / 12);
				for (let y = -edge; y < edge; y++)
					assert(image.data[4 * ((pivot[1] - frames.rise + Math.min(0, drop) + y) * image.width + x + pivot[0]) + 3], `Unsupported insert ${mode} ${step} ${x},${y}`);
			}
			const cell = pack.add(image);
			cell[4] += 80 - pivot[0];
			cell[5] += 122 - pivot[1];
			strip.push({ cell, drop });
		}
	}
	const atlas = pack.pack(512);
	const data = JSON.stringify(frames) + '\n';
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(file)).data.equals(atlas.data), 'SQLite mount changed');
		assert.equal(readFileSync(manifest, 'utf8'), data);
	} else {
		writeFileSync(file, PNG.sync.write(atlas, { filterType: 0, deflateStrategy: 0 }));
		writeFileSync(manifest, data);
	}
} finally {
	await browser.close();
}
