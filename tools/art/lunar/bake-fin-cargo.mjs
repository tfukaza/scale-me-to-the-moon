import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { stableFrame } from './bake-cutaway.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/fin-cargo.png';
const sheet = new PNG({ width: 128, height: 64 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (let index = 0; index < 4; index++) {
		let normal;
		for (const selected of [false, true]) {
			const frame = outlineCargo(await stableFrame(page, async args =>
				(await import('/fin-cargo.js')).finCargoFrame(...args),
				[index, selected], 'Fin pallet ' + index + '/' + selected));
			if (normal) {
				let changed = 0;
				for (let i = 0; i < frame.data.length; i += 4) {
					assert.equal(normal[i + 3], frame.data[i + 3], 'Selection changed silhouette');
					if (normal.readUInt32BE(i) !== frame.data.readUInt32BE(i)) changed++;
				}
				assert(changed >= 16, 'Hidden mint rail');
			} else normal = frame.data;
			PNG.bitblt(frame, sheet, 0, 0, 32, 32, index * 32, selected ? 32 : 0);
		}
	}
} finally { await browser.close(); }
if (process.argv.includes('--verify')) {
	const saved = PNG.sync.read(readFileSync(file));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert(saved.data.equals(sheet.data), 'Fin cargo atlas changed');
} else writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
