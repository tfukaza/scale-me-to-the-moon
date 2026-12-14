import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const atlas = new YardSheet();
const poses = [];
const path = '../../../app/static/machines/pallet-vault.png';
const manifest = '../../../app/src/lib/pallet/vault.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const info = { positions: [] };
try {
	const page = await artStudio(browser);
	function bitmap(data, name) {
		return raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'vault ' + name);
	}
	for (let i = 0; i < 74; i++) {
		const { data, table, record, pockets, inlet, copy } = await page.evaluate(
			async (i) => (await import('/pallet-vault.js')).vault(Math.floor(i / 37), i % 37),
			i,
		);
		poses.push(bitmap(data, i));
		if (i === 0) Object.assign(info, { pockets, inlet, copy });
		info.positions.push({ table, record });
	}
	info.attachments = [];
	for (let i = 0; i <= 12; i++) {
		const data = await page.evaluate(async (i) => (await import('/pallet-vault.js')).attachment(i), i);
		info.attachments.push(atlas.add(bitmap(data, 'module ' + i)));
	}
} finally {
	await browser.close();
}
// A carriage moves in front of the housing. Bake both together to preserve
// occlusion, then keep every invariant pixel only once. The raster is binary
// alpha, so overlaying a pose reconstructs its original pixels exactly.
const base = new PNG({ width: 160, height: 176 });
for (let i = 0; i < base.data.length; i += 4) {
	const sample = poses[0].data.readUInt32BE(i);
	if (!sample || !poses.every((pose) => pose.data.readUInt32BE(i) === sample)) continue;
	base.data.writeUInt32BE(sample, i);
	for (const pose of poses) pose.data.writeUInt32BE(0, i);
}
info.housing = atlas.add(base);
for (const [index, pose] of poses.entries()) info.positions[index].lift = atlas.add(pose);
const sheet = atlas.pack(640);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(info));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(info) + '\n');
}
