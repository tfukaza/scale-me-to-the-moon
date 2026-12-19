import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/address-clock.png';
const json = '../../../app/src/lib/pallet/works/address-clock.json';
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	const frame = (letter, life, blocked = false) => stableFrame(page,
		async args => (await import('/address-clock.js')).addressClock(...args),
		[letter, life, blocked], 'Clock ' + letter + ' ' + life);
	const sheet = new YardSheet();
	const idle = await frame('', -1);
	const base = sheet.add(idle);
	// Both inserts are cut from a full render. Applying the letter, gauge
	// and alarm in any combination must reproduce the assembled machine.
	const patch = (src, under = idle) => {
		for (let i = 0; i < src.data.length; i += 4) {
			if (src.data.readUInt32LE(i) === under.data.readUInt32LE(i)) src.data.fill(0, i, i + 4);
			else assert.equal(src.data[i + 3], 255);
		}
		return sheet.add(src);
	};
	const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789?';
	const faces = [], hands = [];
	for (const key of keys) faces.push(patch(await frame(key, -1)));
	for (let i = 0; i <= 24; i++) hands.push(patch(await frame('', i / 24)));
	const alarm = patch(await frame('', 0, true), await frame('', 0));
	const atlas = sheet.pack(256);
	const data = JSON.stringify({base, keys, faces, hands, alarm}) + '\n';
	if (process.argv.includes('--verify')) {
		for (const [key, i, red] of [['W', 0, true], ['E', 24, false], ['X', 13, true]]) {
			const check = new PNG({width: idle.width, height: idle.height});
			for (const [x, y, w, h, u, v] of [base, faces[keys.indexOf(key)], hands[i], ...red ? [alarm] : []])
				for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) {
					const p = ((y + r) * atlas.width + x + q) * 4;
					if (atlas.data[p + 3]) PNG.bitblt(atlas, check, x + q, y + r, 1, 1, u + 80 + q, v + 122 + r);
				}
			assert(check.data.equals((await frame(key, i / 24, red)).data), 'Clock registration ' + key);
		}
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json, 'utf8'), data);
	} else {
		writeFileSync(image, PNG.sync.write(atlas));
		writeFileSync(json, data);
	}
} finally { await browser.close(); }
