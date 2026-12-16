import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-printer.png';
const manifest = '../../../app/src/lib/pallet/works/printer.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = { centers: [-27, -9, 9, 27] };
const atlas = new YardSheet();
const layers = {};
try {
	const page = await artStudio(browser);
	for (const [id, count] of Object.entries({ body: 1, lens: 13, well: 2, preview: 12, final: 12, lip: 2 })) {
		const row = (frames[id] = []);
		const native = (layers[id] = []);
		for (let i = 0; i < count; i++) {
			const cell = await stableFrame(
				page,
				(args) => import('/pallet-printer.js').then((m) => m.printerFrame(...args)),
				[id, i],
				id + ' ' + i,
			);
			native.push(cell);
			row.push(atlas.add(cell));
		}
	}
} finally {
	await browser.close();
}
// The pack must stay inside its own guide and under the lip. Check the
// registered opaque pixels before trimming, including the last lift stroke.
for (const type of ['preview', 'final']) {
	for (const [step, cell] of layers[type].entries()) {
		let contact = 0,
			covered = 0,
			open = 0;
		for (let i = 3; i < cell.data.length; i += 4) {
			if (!cell.data[i]) continue;
			const u = (Math.floor(i / 4) % cell.width) - 80;
			assert.ok(Math.abs(u) < 9, 'Crossed into the adjoining socket');
			if (layers.well[1].data[i]) contact++;
			if (layers.lip[1].data[i]) covered++;
			else open++;
		}
		assert.ok(contact > 32 && open > 48, type + ' missing load at ' + step);
		if (step === 11) assert.ok(covered > 10, type + ' missed the lip');
	}
}
const sheet = atlas.pack(384);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
