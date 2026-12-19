import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);

const target = '../../../app/static/machines/blueprint-columns.png';
const manifest = '../../../app/src/lib/pallet/works/blueprint-columns.json';
const size = 36;
const exposure = 48;
const scale = 6;
const art = {
	plan: ['Standard'],
	engine: ['Standard'],
	cone: ['Standard', 'Reinforced'],
	body: ['Standard', 'Reinforced'],
	tank: ['Standard', 'Reinforced', 'Cryogenic'],
	nozzle: ['Standard', 'Reinforced'],
	pipe: [0, 1, 2, 3],
	chamber: ['Standard', 'Reinforced'],
	valve: [0, 1, 2, 3],
};
const cells = Object.entries(art).flatMap(([kind, variants]) => variants.map(variant => [kind, variant]));
const frames = Object.fromEntries(Object.keys(art).map(kind => [kind, {}]));
const sheet = new PNG({ width: cells.length * size, height: size });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [index, [kind, variant]] of cells.entries()) {
		const raw = await page.evaluate(async args =>
			(await import('/grid-cargo.js')).blueprintColumnFrame(...args), [kind, variant, exposure, scale]);
		const source = raster(PNG.sync.read(Buffer.from(raw, 'base64')), scale, kind + ' ' + variant);
		let left = exposure, top = exposure, right = 0, bottom = 0;
		for (let y = 0; y < exposure; y++) {
			for (let x = 0; x < exposure; x++) {
				if (!source.data[(y * exposure + x) * 4 + 3]) continue;
				left = Math.min(left, x);
				top = Math.min(top, y);
				right = Math.max(right, x);
				bottom = Math.max(bottom, y);
			}
		}
		const width = right - left + 1, height = bottom - top + 1;
		const sprite = new PNG({ width: size, height: size });
		assert(Math.max(width, height) <= size - 4, kind + ' exceeds its frame');
		PNG.bitblt(source, sprite, left, top, width, height, Math.floor((size - width) / 2), Math.floor((size - height) / 2));
		// The control surface uses the neutral instrument-print ramp.
		for (let p = 0; p < sprite.data.length; p += 4) {
			if (!sprite.data[p + 3]) continue;
			const [r, g, b] = sprite.data.subarray(p, p + 3);
			const gray = Math.round(12 + (r * 0.22 + g * 0.69 + b * 0.09) * 0.92);
			sprite.data.fill(gray, p, p + 3);
		}
		PNG.bitblt(outlineCargo(sprite), sheet, 0, 0, size, size, index * size, 0);
		frames[kind][variant] = index;
	}
} finally {
	await browser.close();
}

const json = JSON.stringify({ frames, count: cells.length }) + '\n';
if (process.argv.includes('--verify')) {
	const previous = PNG.sync.read(readFileSync(target));
	assert.equal(previous.width, sheet.width);
	assert.equal(previous.height, sheet.height);
	assert.ok(previous.data.equals(sheet.data), 'Blueprint column atlas changed');
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(target, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
