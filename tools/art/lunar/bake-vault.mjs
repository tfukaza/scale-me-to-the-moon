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
const manifest = '../../../app/src/lib/floor/buildings/vault.json';
// Only solid paint counts towards clearances. The soft rim can cross a lip.
const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const info = { positions: [] };
try {
	const page = await artStudio(browser);
	const shutters = [];
	for (let step = 0; step <= 9; step++) {
		const shutter = await stableFrame(page,
			async (args) => (await import('/pallet-vault.js')).registerFrame(...args),
			[step], 'Intake register ' + step);
		assert(!shutters.some(frame => frame.data.equals(shutter.data)), 'Duplicate register step ' + step);
		shutters.push(shutter);
	}
	info.register = shutters.map(frame => atlas.add(frame));
	const drawer = async (write, step) =>
		stableFrame(
			page,
			async (args) => (await import('/pallet-vault.js')).magazineFrame(...args),
			[write, step],
			'Vault drawer ' + [write, step].join('/'),
		);
	const offsets = await page.evaluate(async () => (await import('/pallet-vault.js')).magazineMounts());
	const positions = [[], []];
	const pockets = [];
	for (let step = 0; step <= 5; step++) {
		positions[0].push(await drawer(false, step));
		positions[1].push(await drawer(true, step));
		if (step === 0) continue;
		const opening = await page.evaluate(
			async (step) => (await import('/pallet-vault.js')).magazineOpening(step),
			step,
		);
		pockets.push(windowMask(opening));
	}
	for (const column of [0, 132]) checkOpening(pockets, column);
	const parked = await drawer(null, 0);
	// At full retraction the moving strip is behind the wall. The fixed
	// window alone must still distinguish both jobs from a vacant drive.
	const windows = [parked, positions[0][0], positions[1][0]];
	for (const [i, pose] of windows.entries())
		assert.ok(!windows.slice(0, i).some((other) => pose.data.equals(other.data)), 'Hidden disk window');
	const casing = housing([parked, ...positions.flat()]);
	info.magazine = {
		offsets,
		pockets,
		casing,
		parked: atlas.add(parked),
		positions: positions.map((row) => row.map((frame) => atlas.add(frame))),
	};
	function bitmap(data, name) {
		return raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'vault ' + name);
	}
	for (let i = 0; i < 74; i++) {
		const { data, table, record, pockets, inlet, copy, mouth } = await page.evaluate(
			async (i) => (await import('/pallet-vault.js')).vault(Math.floor(i / 37), i % 37),
			i,
		);
		poses.push(bitmap(data, i));
		if (i === 0) Object.assign(info, { pockets, inlet, copy, receiver: receiver(mouth, table, record) });
		info.positions.push({ table, record });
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
	info.shutter = [];
	for (let i = 0; i < 7; i++)
		info.shutter.push(atlas.add(await stableFrame(
			page,
			async (args) => (await import('/pallet-vault.js')).shutterFrame(...args),
			[i],
			'Stock shutter ' + i,
		)));
	const attachment = async (i) =>
		bitmap(await page.evaluate(async (i) => (await import('/pallet-vault.js')).attachment(i), i), 'module ' + i);
	info.spring = [];
	for (const rise of [2, 1, -1]) {
		const frame = await stableFrame(
			page,
			async (args) => (await import('/pallet-vault.js')).attachment(...args),
			[5, rise],
			'Dispatch shoe ' + rise,
		);
		info.spring.push({ rise, frame: atlas.add(frame) });
	}
	// The upper lip shields the carton, but never overpaint the winch or
	// hydraulic line. Retain only pixels visible in every full depth pass.
	const lintel = await attachment(13);
	// The highest tape can project above the steel lintel. Clip it to the
	// lower silhouette even where the front winch obscures the lintel itself.
	const edge = [];
	let left;
	for (let x = 0; x < lintel.width; x++)
		for (let y = lintel.height - 1; y >= 0; y--)
			if (lintel.data[4 * (y * lintel.width + x) + 3]) {
				left ??= x;
				assert.equal(x, left + edge.length, 'Discontinuous upper aperture');
				edge.push(y - 122 + 1);
				break;
			}
	assert.ok(edge.length);
	info.lintel = { x: left - 80, edge };
	info.attachments = [];
	for (let i = 0; i <= 12; i++) {
		const frame = await attachment(i);
		if (i >= 11) {
			for (let j = 0; j < lintel.data.length; j += 4) {
				const pixel = lintel.data.readUInt32BE(j);
				if (!pixel || frame.data[j + 3]) continue;
				if (poses.every((f) => f.data.readUInt32BE(j) === pixel) && drives.every((f) => f.data.readUInt32BE(j) === pixel))
					frame.data.writeUInt32BE(pixel, j);
			}
			checkSeal(frame);
		}
		info.attachments.push(atlas.add(frame));
	}
} finally {
	await browser.close();
}
// The taller revision must have a recognizable silhouette in either
// pocket, independent of the selected runtime tint. Use alpha only.
function checkSeal(face) {
	for (const [u, v] of info.pockets) {
		let visible = 0;
		for (let y = 0; y < 36; y++)
			for (let x = 0; x < 44; x++) {
				const head = 4 * ((224 + y) * cargo.width + x) + 3;
				if (cargo.data[head] === 255 || cargo.data[head + 132 * 4] !== 255) continue;
				const dx = u + x - 22, dy = v + y - 28;
				if (dy < info.lintel.edge[dx - info.lintel.x]) continue;
				if (!face.data[4 * ((dy + 122) * face.width + dx + 80) + 3]) visible++;
			}
		assert.ok(visible >= 8, 'Stock opening hides revision seal at ' + [u, v]);
	}
}
// Measure the rim and travel once. Every pose uses the shared cargo sheet
// at runtime, with the cut made on exactly these native pixel boundaries.
function receiver(mouth, table, record) {
	const edge = Array.from({ length: 44 }, (_, i) => {
		const x = table[0] + i - 22;
		const index = x < mouth[1][0] ? 0 : 1;
		const [u, v] = mouth[index], [a, b] = mouth[index + 1];
		return Math.round(v + ((x - u) * (b - v)) / (a - u));
	});
	assert.equal(table[0], record[0]);
	function depth(column, row, top) {
		let distance = 0;
		for (let x = 0; x < 44; x++)
			for (let y = 0; y < 36; y++) {
				if (cargo.data[4 * ((row + y) * cargo.width + column + x) + 3] !== 255) continue;
				assert.ok(top + y <= edge[x], 'Receiver obstructs raised cargo');
				distance = Math.max(distance, edge[x] - top - y + 1);
			}
		assert.ok(distance > 0);
		return distance;
	}
	return {
		edge,
		tray: depth(0, 260, table[1] - 26),
		box: depth(0, 224, record[1] - 28),
		revised: depth(132, 224, record[1] - 28),
	};
}

// Retain just the visible runs through the side hatch. An opaque column
// of the model between the camera and the load always wins the depth test.
function windowMask({ data, vent }) {
	const mask = PNG.sync.read(Buffer.from(data, 'base64'));
	const runs = [];
	for (let y = 0; y < mask.height / 6; y++) {
		let start;
		for (let x = 0; x <= mask.width / 6; x++) {
			let alpha = 0;
			if (x < mask.width / 6)
				for (let v = 0; v < 6; v++)
					for (let u = 0; u < 6; u++)
						alpha += mask.data[4 * ((6 * y + v) * mask.width + 6 * x + u) + 3];
			if (alpha >= 36 * 128) start ??= x;
			else if (start !== undefined) {
				runs.push(start - 80, y - 122, x - start);
				start = undefined;
			}
		}
	}
	return { center: vent, runs };
}

// The hatch must reveal more of the common silhouette at every extension,
// right through the high seal on a revised record at full reach.
function checkOpening(pockets, column) {
	const outline = [];
	for (let x = 0; x < 44; x++)
		for (let y = 0; y < 36; y++)
			if (cargo.data[4 * ((224 + y) * cargo.width + column + x) + 3] === 255) outline.push([x - 22, y - 28]);
	let visible = 0;
	for (const { center: [u, v], runs } of pockets) {
		const count = outline.filter(([x, y]) => {
			for (let i = 0; i < runs.length; i += 3)
				if (v + y === runs[i + 1] && u + x >= runs[i] && u + x < runs[i] + runs[i + 2]) return true;
			return false;
		}).length;
		assert.ok(count > visible, 'Drawer masks hide the transfer');
		visible = count;
	}
	assert.equal(visible, outline.length, 'Drawer clips a loaded record at full reach');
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
