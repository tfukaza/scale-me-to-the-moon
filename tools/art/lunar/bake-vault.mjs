import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
process.chdir(import.meta.dirname);
const atlas = new YardSheet();
const poses = [];
const drives = [];
const path = '../../../app/static/machines/pallet-vault.png';
const manifest = '../../../app/src/lib/pallet/vault.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const info = { positions: [] };
try {
	const page = await artStudio(browser);
	const drawer = async (key, write, version, step) =>
		stableFrame(
			page,
			async (args) => (await import('/pallet-vault.js')).magazineFrame(...args),
			[key, write, version, step],
			'Vault drawer ' + [key, write, version, step].join('/'),
		);
	const offsets = await page.evaluate(async () => (await import('/pallet-vault.js')).magazineMounts());
	const positions = [];
	for (const write of [false, true])
		for (let key = 0; key < 3; key++)
			for (let version = 0; version < 3; version++) {
				const row = [];
				for (let step = 0; step < 6; step++) row.push(await drawer(key, write, version, step));
				positions.push(row);
			}
	const parked = await drawer(-1, false, 0, 0);
	const casing = housing([parked, ...positions.flat()]);
	info.magazine = {
		offsets,
		casing,
		parked: atlas.add(parked),
		positions: positions.map((row) => row.map((frame) => atlas.add(frame))),
	};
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
	// The return half of each stroke uses the same frames in reverse.
	for (let i = 0; i <= 12; i++) {
		const frame = await stableFrame(
			page,
			async (args) => (await import('/pallet-vault.js')).vaultDrive(...args),
			[i > 6 ? i - 6 : i, i > 6],
			'PostgreSQL drive ' + i,
		);
		assert.ok(!drives.some((pose) => pose.data.equals(frame.data)), 'Duplicate drive frame ' + i);
		drives.push(frame);
	}
} finally {
	await browser.close();
}
// A carriage moves in front of the housing. Bake both together to preserve
// occlusion, then keep every invariant pixel only once. The raster is binary
// alpha, so overlaying a pose reconstructs its original pixels exactly.
function housing(frames) {
	const base = new PNG({ width: 160, height: 176 });
	for (let i = 0; i < base.data.length; i += 4) {
		const sample = frames[0].data.readUInt32BE(i);
		if (!sample || !frames.every((pose) => pose.data.readUInt32BE(i) === sample)) continue;
		base.data.writeUInt32BE(sample, i);
		for (const pose of frames) pose.data.writeUInt32BE(0, i);
	}
	return atlas.add(base);
}
info.housing = housing(poses);
// Every pixel swept by the fork must remain independent of the drive.
// Check that each full render matches the parked lift before separating it.
for (let i = 0; i < poses[0].data.length; i += 4) {
	if (!poses.some((pose) => pose.data[i + 3])) continue;
	for (const drive of drives) {
		assert.equal(drive.data.readUInt32BE(i), poses[0].data.readUInt32BE(i), 'Drive intersects lift at ' + i);
		drive.data.writeUInt32BE(0, i);
	}
}
info.postgres = housing(drives);
info.drive = drives.map((frame) => atlas.add(frame));
for (const frame of [info.postgres, ...info.drive])
	assert.ok(frame[5] >= info.housing[5], 'PostgreSQL exceeds compact roof clearance');
for (const [index, pose] of poses.entries()) info.positions[index].lift = atlas.add(pose);
const sheet = atlas.pack(640);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(info));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(info) + '\n');
}
