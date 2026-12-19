import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-gpu.png';
const manifest = '../../../app/src/lib/pallet/works/gpu.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const frames = {};
const atlas = new YardSheet();
const liftStroke = [-8, -4, 0, 4, 8, 12, 16, 20, 24, 27];

// Preserve the complete fan shroud and the shadows cast by the two rotors.
// Only changed pixels need to move. The silhouette is identical at rest.
function splitFans(poses) {
	const [rest, ...turn] = poses;
	frames.base = atlas.add(rest);
	frames.fan = turn.map((cell) => {
		for (let p = 0; p < cell.data.length; p += 4) {
			assert.equal(cell.data[p + 3], rest.data[p + 3]);
			if (cell.data.readUInt32BE(p) === rest.data.readUInt32BE(p)) cell.data.writeUInt32BE(0, p);
		}
		return atlas.add(cell);
	});
}

// The front faces of the moving clamp must cover the carton. Split the
// assembled, depth-tested socket at that surface, keeping its own shadows.
function splitClamp(cell, matte) {
	const front = new PNG({ width: cell.width, height: cell.height });
	for (let p = 0; p < cell.data.length; p += 4) {
		if (matte.data[p] < 128) continue;
		front.data.writeUInt32BE(cell.data.readUInt32BE(p), p);
		cell.data.writeUInt32BE(0, p);
	}
	return { back: atlas.add(cell), jaw: atlas.add(front) };
}

try {
	const page = await artStudio(browser);
	for (const [id, count] of Object.entries({
		base: 8, blank: 1, failed: 1, ready: 1, flag: 3,
		receive: liftStroke.length, prefill: 6, decode: 5, release: liftStroke.length,
	})) {
		const cells = [];
		const lift = (i) => id === 'receive' ? liftStroke[i]
			: id === 'release' ? liftStroke[liftStroke.length - i - 1] : id === 'ready' ? liftStroke[0] : 27;
		const sample = (i, matte = false) => stableFrame(page,
			args => import('/pallet-gpu.js').then(m => m.gpuFrame(...args)), [id, i, lift(i), matte], id + ' ' + i);
		for (let i = 0; i < count; i++) {
			const cell = await sample(i);
			// The independent load can move while the platen is below the rim.
			if (id !== 'receive' && id !== 'release')
				assert(!cells.some(prev => prev.data.equals(cell.data)), 'Indistinguishable ' + id + ' ' + i);
			cells.push(cell);
		}
		if (id === 'base') splitFans(cells);
		else if (id === 'flag') frames.flag = cells.map(cell => atlas.add(cell));
		else if (count === 1) frames[id] = atlas.add(cells[0]);
		else {
			const row = frames[id] = [];
			for (const [i, cell] of cells.entries()) row.push({ ...splitClamp(cell, await sample(i, true)), lift: lift(i) });
		}
	}
	const mounts = await page.evaluate(async () => (await import('/pallet-gpu.js')).gpuMounts());
	assert.deepEqual(mounts.feeder, [-1.5, 1]);
	assert.deepEqual(mounts.output, [-1.5, 0.5]);
	Object.assign(frames, mounts);
} finally {
	await browser.close();
}
const sheet = atlas.pack(384);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(frames));
} else {
	writeFileSync(path, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
}
