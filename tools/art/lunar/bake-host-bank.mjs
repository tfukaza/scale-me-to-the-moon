import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const verify = process.argv.includes('--verify');
const image = '../../../app/static/machines/host-bank.png';
const json = '../../../app/src/lib/pallet/works/host-bank.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const sheet = new YardSheet();

// The regular 3-tile foundation projects its equipment tray 22 pixels above
// the deck. Seat the 2-tile cabinet there, retaining the foundation pivot.
const rise = 22;
function cell(pixels) {
	const frame = sheet.add(pixels);
	frame[5] -= rise;
	return frame;
}

const examples = [];
async function bake(page, owned) {
	const length = owned ? 9 : 18;
	const render = (slots = [], ready = 0, stroke = 0) => stableFrame(page,
		async args => (await import('/host-bank.js')).bankFrame(...args),
		[owned, slots, ready, stroke], 'Host bank ' + [owned, slots.join('/'), ready, stroke].join(' '));
	const rest = await render();
	const base = cell(rest);
	// Changes to contacts, dial segments and the indicator are taken from
	// the complete machine. Only opaque pixels inside its shell may change.
	async function patch(...args) {
		const src = await render(...args);
		for (let p = 0; p < src.data.length; p += 4) {
			assert.equal(src.data[p + 3], rest.data[p + 3], 'Exterior changed: ' + args);
			if (src.data.readUInt32BE(p) === rest.data.readUInt32BE(p)) src.data.writeUInt32BE(0, p);
		}
		return cell(src);
	}
	const units = [], stroke = [], contacts = [];
	for (let d = 1; d <= 9; d++) units.push(await patch([], d));
	const tens = owned ? undefined : await patch([], 10);
	for (let f = 1; f <= 8; f++) stroke.push(await patch([], 0, f / 8));
	for (let i = 0; i < length; i++) {
		const slot = {};
		for (const state of ['ready', 'boot', 'off', 'cool']) {
			const slots = [];
			slots[i] = state;
			slot[state] = await patch(slots);
		}
		contacts.push(slot);
	}

	if (verify) {
		for (const [ready, boot, phase] of [[0, length, 1], [length, 0, 8], [length - 1, 0, 3], [3, 4, 6], [0, 0, 2]]) {
			const slots = contacts.map((_, i) => i < ready ? 'ready' : i < ready + boot ? 'boot' : phase === 3 ? 'off' : 'cool');
			const parts = [base, units[ready % 10 - 1], ready >= 10 && tens, stroke[phase - 1],
				...slots.map((state, i) => contacts[i][state])];
			examples.push([parts.filter(Boolean), await render(slots, ready, phase / 8)]);
		}
	}
	return { base, units, tens, stroke, contacts };
}

try {
	const page = await artStudio(browser);
	const frames = { rental: await bake(page, false), owned: await bake(page, true) };
	const atlas = sheet.pack(256);
	const data = JSON.stringify(frames) + '\n';
	if (verify) {
		for (const [parts, expected] of examples) {
			const assembled = new PNG({ width: expected.width, height: expected.height });
			for (const [x, y, w, h, u, v] of parts) {
				for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) {
					const pos = ((y + a) * atlas.width + x + b) * 4;
					if (atlas.data[pos + 3]) PNG.bitblt(atlas, assembled, x + b, y + a, 1, 1, u + 80 + b, v + 122 + rise + a);
				}
			}
			assert(assembled.data.equals(expected.data), 'Host contact registration: ' + parts);
		}
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json, 'utf8'), data);
	} else {
		writeFileSync(image, PNG.sync.write(atlas, { filterType: 0, deflateStrategy: 0 }));
		writeFileSync(json, data);
	}
} finally {
	await browser.close();
}
