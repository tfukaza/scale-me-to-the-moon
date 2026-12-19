import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/edge.json';
const path = '../../../app/static/machines/pallet-edge.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const info = { records: [], path: [] };
const atlas = new YardSheet();
try {
	const page = await artStudio(browser);
	let housing;
	for (const [part, count] of Object.entries({
		case: 2,
		rail: 26,
		claw: 26,
		gate: 6,
		copy: 10,
		alarm: 2,
		shoe: 42,
		pointer: 10,
		fans: 7,
		lift: 1,
	})) {
		const frames = (info[part] = []);
		for (let i = 0; i < count; i++) {
			const { data, record, table, inlet, output, slots } = await page.evaluate(
				async (args) => (await import('/pallet-edge.js')).bakeEdge(...args),
				[part, i],
			);
			if (part === 'case') Object.assign(info, { table, inlet, output, slots });
			if (part === 'claw') info.records.push(record);
			if (part === 'shoe') info.path.push(record);
			const src = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, part + ' ' + i);
			if (part === 'case' && !i) housing = src;
			if (part === 'fans') {
				// Retain only rotor pixels visible through the fixed guards.
				for (let j = 0; j < src.data.length; j += 4) {
					if (src.data.readUInt32LE(j) === housing.data.readUInt32LE(j)) src.data.writeUInt32LE(0, j);
					else assert.ok(src.data[j + 3], 'Fan opens a hole in its housing');
				}
			}
			frames.push(atlas.add(src));
		}
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(384);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(info));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(info) + '\n');
}
