import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/entrance.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const frame = (letter, closed = 0, power = true, selected = false) => stableFrame(page,
		async args => (await import('/entrance.js')).entrance(...args),
		[letter, closed, power, selected], 'Entrance ' + letter + ' ' + closed);
	const sheet = new PNG({ width: 800, height: 128 });
	const base = await frame([]);
	for (let i = 0; i < 10; i++) {
		const pose = i === 0 ? base : await frame([], i === 8 ? 0 : Math.min(1, i / 7), i !== 9, i === 8);
		PNG.bitblt(pose, sheet, 0, 0, 80, 96, i * 80, 0);
	}
	// The same initial is punched into the clerk's clock and the entrance.
	// Bake only the ink that differs from the unlettered housing.
	const { keys, letters } = await page.evaluate(async () => {
		const { keys, type } = await import('/address-clock.js');
		return { keys, letters: type };
	});
	assert.equal(letters.length, keys.length);
	assert.equal(keys + '?', JSON.parse(readFileSync('../../../app/src/lib/pallet/works/address-clock.json', 'utf8')).keys);
	for (const [i, letter] of letters.entries()) {
		const glyph = await frame(letter);
		for (let p = 0; p < glyph.data.length; p += 4) {
			if (base.data.readUInt32LE(p) === glyph.data.readUInt32LE(p)) continue;
			const x = p / 4 % 80 - 25, y = Math.floor(p / 320) - 21;
			assert(x >= 0 && x < 20 && y >= 0 && y < 32, 'Glyph outside mount ' + x + ',' + y);
			const q = ((96 + y) * 800 + i * 20 + x) * 4;
			sheet.data.writeUInt32LE(glyph.data.readUInt32LE(p), q);
		}
	}
	if (process.argv.includes('--verify')) {
		// Moving hardware may occlude the panel only outside the printed area.
		for (const [pose, key] of [[1, 'W'], [4, 'A'], [7, 'E'], [8, '9']]) {
			const index = keys.indexOf(key);
			const ref = await frame(letters[index], pose === 8 ? 0 : pose / 7, true, pose === 8);
			const assembled = new PNG({ width: 80, height: 96 });
			PNG.bitblt(sheet, assembled, pose * 80, 0, 80, 96, 0, 0);
			for (let y = 0; y < 32; y++) for (let x = 0; x < 20; x++) {
				const q = ((96 + y) * sheet.width + index * 20 + x) * 4;
				if (sheet.data[q + 3])
					assembled.data.writeUInt32LE(sheet.data.readUInt32LE(q), ((21 + y) * 80 + 25 + x) * 4);
			}
			assert(assembled.data.equals(ref.data), 'Signal registration ' + key);
		}
		assert(PNG.sync.read(readFileSync(image)).data.equals(sheet.data));
	} else writeFileSync(image, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
