import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/call-sign.png';
const json = '../../../app/src/lib/pallet/works/call-sign.json';
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	const frame = (...args) => stableFrame(page, async params => (await import('/call-sign.js')).callSign(...params),
		args, 'Tracking ID ' + args.join('/'));
	const sheet = new YardSheet();
	const idle = await frame(-1, -1, 0, 0);
	const base = sheet.add(idle);
	function patch(src) {
		for (let i = 0; i < src.data.length; i += 4) {
			if (src.data.readUInt32LE(i) === idle.data.readUInt32LE(i)) src.data.fill(0, i, i + 4);
			else assert.equal(src.data[i + 3], 255, 'Overlay left the housing at ' + i / 4);
		}
		return sheet.add(src);
	}
	const tens = [], units = [], lamps = [], relay = [];
	for (let i = 0; i < 10; i++) {
		tens.push(patch(await frame(i, -1, 0, 0)));
		units.push(patch(await frame(-1, i, 0, 0)));
	}
	for (let i = 1; i <= 4; i++) lamps.push(patch(await frame(-1, -1, i, 0)));
	for (let i = 1; i <= 6; i++) relay.push(patch(await frame(-1, -1, 0, i / 6)));
	const atlas = sheet.pack(192);
	const data = JSON.stringify({base, tens, units, lamps, relay}) + '\n';
	if (process.argv.includes('--verify')) {
		for (const [l, r, s] of [[0, 1, 1], [1, 3, 2], [2, 4, 3], [8, 9, 4]]) {
			for (let p = 0; p <= relay.length; p++) {
				const check = new PNG({width: idle.width, height: idle.height});
				const layers = [base, tens[l], units[r], lamps[s - 1]];
				if (p) layers.push(relay[p - 1]);
				for (const [x, y, w, h, u, v] of layers)
					for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) {
						const from = ((y + a) * atlas.width + x + b) * 4;
						if (atlas.data[from + 3]) PNG.bitblt(atlas, check, x + b, y + a, 1, 1, u + 80 + b, v + 122 + a);
					}
				assert(check.data.equals((await frame(l, r, s, p / relay.length)).data), 'Misregistered status or relay ' + s + '/' + p);
			}
		}
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json, 'utf8'), data);
	} else {
		writeFileSync(image, PNG.sync.write(atlas));
		writeFileSync(json, data);
	}
} finally { await browser.close(); }
