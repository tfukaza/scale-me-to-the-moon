import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import { outlineCargo } from './cargo-outline.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/grid-cargo.png';
const manifest = '../../../app/src/lib/pallet/works/grid-cargo.json';
const loads = [
	'ticket', 'purple', 'green', 'orange', 'nozzle', 'fins', 'receipt', 'saved kit',
	'teal cone', 'purple cone', 'orange-red cone', 'rocket', 'tank', 'engine',
];
const width = 32, height = 40, scale = 8;
// Keep 0–13 stable. Fins and nozzle already ride open in cells 5 and 4.
const inserts = [0, 3, 4, 5];
const reinforced = ['teal', 'purple', 'orange-red'].map(color => color + ' reinforced cone');
const plans = ['rocket', 'engine'].flatMap(kind => [0, 1, 2, 3].map(n => kind + ' plan ' + n));
const folios = [1, 2, 3, 4].map(n => 'Held sheets ' + n);
const reels = ['short reel', 'full reel', 'short master', 'full master'];
const studies = ['cone frame', 'vehicle frame', 'cone print', 'vehicle print'];
const publications = ['feed page', 'headline edition'];
const artwork = [...loads, ...reinforced, ...plans, ...folios, ...reels, ...studies, ...publications];
const sheet = new PNG({ width: (artwork.length + inserts.length) * width, height });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [index, load] of artwork.entries()) {
		const raw = await page.evaluate(async args =>
			(await import('/grid-cargo.js')).gridCargoFrame(...args), [index, scale]);
		const tile = raster(PNG.sync.read(Buffer.from(raw, 'base64')), scale, load);
		const cell = index < loads.length ? index : index + inserts.length;
		PNG.bitblt(studies.includes(load) || reels.includes(load) ? outlineCargo(tile) : tile, sheet, 0, 0, width, height, cell * width, 0);
	}
	const renderBed = reverse => page.evaluate(async args =>
		(await import('/grid-cargo.js')).gridCargoBed(...args), [scale, reverse]);
	const { data, seat } = await renderBed(false);
	const plate = PNG.sync.read(Buffer.from(data, 'base64'));
	if (process.argv.includes('--verify')) {
		const reversed = PNG.sync.read(Buffer.from((await renderBed(true)).data, 'base64'));
		assert(plate.data.equals(reversed.data), 'Order-dependent pallet depth');
	}
	const bed = raster(plate, scale, 'Open carrier bed');
	const { frames } = JSON.parse(readFileSync('../../../app/src/lib/pallet/kit-cargo.json', 'utf8'));
	const kits = PNG.sync.read(readFileSync('../../../app/static/machines/kit-cargo.png'));
	for (const [j, part] of inserts.entries()) {
		const [u, v, w, h, dx, dy] = frames[2 * part];
		const tile = new PNG({ width, height });
		const body = new PNG({ width, height });
		bed.data.copy(tile.data);
		// Transfer solid paint only. Rebuild the edge against the bed so
		// the insert casts contact ink on the slats without a double rim.
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const color = kits.data.readUInt32BE(4 * ((v + y) * kits.width + u + x));
			if ((color & 255) !== 255) continue;
			const px = seat[0] + dx + x, py = seat[1] + 7 + dy + y;
			const out = 4 * (py * width + px);
			if (py >= seat[1]) assert.equal(bed.data[out + 3], 255, 'Unsupported kit insert');
			body.data.writeUInt32BE(color, out);
			tile.data.writeUInt32BE(color, out);
		}
		PNG.bitblt(outlineCargo(tile, body), sheet, 0, 0, width, height, (loads.length + j) * width, 0);
	}
} finally {
	await browser.close();
}
// Measure each load against the two forward edges of the roof opening.
// A thin receipt should spend the same fraction of the stroke visible
// as a tall rocket. Include the soft rim in the clearance.
const labels = [...loads, 'nose cone', 'capsule', 'fuel tank', 'solar array', ...artwork.slice(loads.length)];
const clearance = labels.map((_, i) => {
	let travel = 0;
	for (let x = -12; x < 12; x++) {
		const sill = 30 + Math.round((12 - Math.abs(x + 0.5)) * 7 / 12);
		for (let y = 0; y < height; y++) {
			if (!sheet.data[((i * width + 16 + x) + y * sheet.width) * 4 + 3]) continue;
			travel = Math.max(travel, sill - y);
			break;
		}
	}
	assert(travel > 0);
	return travel;
});
const json = JSON.stringify({ labels, clearance }) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	const saved = PNG.sync.read(readFileSync(file));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert.ok(saved.data.equals(sheet.data), 'Grid cargo atlas changed');
} else {
	writeFileSync(file, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
