import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/check-bank.png';
const json = '../../../app/src/lib/pallet/works/check-bank.json';
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	const sheet = new YardSheet();
	const pack = frame => {
		const cell = sheet.add(frame);
		cell[4] -= 8; // The bank uses a wider art crop around the same pivot.
		return cell;
	};
	const decks = [];
	const flags = [[], []];
	for (const [side, pins] of flags.entries()) {
		const bake = (bits, moving = -1, lift = 0) => stableFrame(
			page, async params => (await import('/check-bank.js')).checkBank(...params),
			[side === 1, bits, moving, lift], 'Check bank ' + [side, bits, moving, lift].join('/'),
		);
		const images = [];
		for (let bits = 0; bits < 8; bits++) {
			const frame = await bake(bits);
			assert(!images.some(prior => prior.equals(frame.data)), 'Hidden check');
			images.push(frame.data);
		}
		const housing = await bake(0, -2);
		const base = housing.data;
		decks.push(pack(housing));
		const masks = new Uint8Array(base.length / 4);
		for (let i = 0; i < 3; i++) {
			const positions = [[], []];
			pins.push(positions);
			for (const [lit, set] of positions.entries()) {
				for (let step = 0; step <= 6; step++) {
					const frame = await bake(lit << i, i, step / 6);
					for (let p = 0; p < base.length; p += 4) {
						if (!frame.data[p + 3] && !base[p + 3] || frame.data.readUInt32BE(p) === base.readUInt32BE(p)) {
							frame.data.writeUInt32BE(0, p);
							continue;
						}
						assert.equal(frame.data[p + 3], 255, 'Flag must paint over the bank');
						const prior = masks[p / 4];
						assert(prior === 0 || prior === i + 1, 'Overlapping flags at ' + [side, i, lit, step, p / 4]);
						masks[p / 4] = i + 1;
					}
					set[step] = pack(frame);
				}
			}
		}
		for (let bits = 0; bits < 8; bits++) {
			for (let p = 0; p < base.length; p += 4) {
				const pin = masks[p / 4] - 1;
				const source = pin >= 0 ? images[bits & (1 << pin)] : base;
				if (images[bits][p + 3] || source[p + 3])
					assert.equal(images[bits].readUInt32BE(p), source.readUInt32BE(p), 'Flag layers must match the assembled bank');
			}
		}
	}
	const atlas = sheet.pack(256);
	const data = JSON.stringify({decks, flags}) + '\n';
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json, 'utf8'), data);
	} else {
		writeFileSync(image, PNG.sync.write(atlas));
		writeFileSync(json, data);
	}
} finally { await browser.close(); }
