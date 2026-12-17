import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo, outlineRadius } from './cargo-outline.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pallet-models.png';
const manifest = '../../../app/src/lib/pallet/works/models.json';
const atlas = new YardSheet();
const masks = new Map();
const rockets = [],
	engines = [],
	ghosts = [],
	links = [];
let cone, keyPlate;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function render(style, index, frame, mask) {
		const data = await page.evaluate(
			async (args) => (await import('/pallet-models.js')).modelFrame(...args),
			[style, index, frame, mask],
		);
		const src = PNG.sync.read(Buffer.from(data, 'base64'));
		return raster(src, 6, style + ' ' + index + ' ' + frame);
	}
	async function cell(style, index, frame = 5) {
		const image = await render(style, index, frame, false);
		// A key in a linked row is real cargo. Only empty slots stay uninked.
		const pad = style === 'ghost' ? 0 : outlineRadius;
		const rect = atlas.add(pad ? outlineCargo(image) : image);
		if (style === 'rocket' || style === 'cone') masks.set(rect, await render(style, index, frame, true));
		assert(rect[2] - 2 * pad <= 16, 'Too wide for carrier');
		assert(rect[3] - 2 * pad <= (frame === 5 ? 26 : 36), 'Too tall for carrier');
		return rect;
	}
	// One unprinted plate fits any numeric row key. Add digits at playback.
	keyPlate = await cell('key', 0);
	cone = await cell('cone', 0);
	for (let i = 0; i < 3; i++) {
		engines.push(await cell('engine', i));
		ghosts.push(await cell('ghost', i));
		links.push(await cell('link', i));
	}
	for (let i = 0; i < 3; i++) {
		const row = [];
		for (let f = 0; f < 6; f++) {
			const rect = await cell('rocket', i, f);
			if (f) {
				assert.equal(rect[4], row[0][4], 'Horizontal drift');
				assert(rect[5] > row[f - 1][5], 'Payload must descend');
				assert.equal(rect[5] + rect[3], row[0][5] + row[0][3], 'Detached base');
			}
			row.push(rect);
		}
		rockets.push(row);
	}
} finally {
	await browser.close();
}
// The upper half is neutral art. Only visible cone enamel contributes
// light to the registered lower mask shared by every paint colour.
const body = atlas.pack(112);
const sheet = new PNG({ width: body.width, height: 2 * body.height });
PNG.bitblt(body, sheet, 0, 0, body.width, body.height, 0, 0);
for (const { rect, left, top } of atlas.cells) {
	const mask = masks.get(rect);
	if (!mask) continue;
	const [x, y, w, h] = rect;
	let painted = 0;
	for (let j = 0; j < h; j++)
		for (let i = 0; i < w; i++) {
			if (mask.data[4 * ((top + j) * mask.width + left + i)] < 128) continue;
			const p = 4 * ((y + j) * body.width + x + i);
			assert.equal(body.data[p + 3], 255, 'Paint crossed the silhouette');
			const light = Math.max(body.data[p], body.data[p + 1], body.data[p + 2]);
			sheet.data.set([light, light, light, 255], p + body.data.length);
			painted++;
		}
	assert(painted > 40 && painted < 90, 'Check cone enamel coverage at ' + rect + ' (' + painted + ')');
}
const json = JSON.stringify({ height: body.height, outlineRadius, rockets, cone, engines, ghosts, links, keyPlate }) + '\n';
if (process.argv.includes('--verify')) {
	const file = PNG.sync.read(readFileSync(image));
	assert.equal(file.width, sheet.width);
	assert.equal(file.height, sheet.height);
	assert.ok(file.data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(image, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
