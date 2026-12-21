import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { YardSheet } from './yard-sheet.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/floor/buildings/modem.json';
const sprite = '../../../app/static/machines/pallet-modem.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const atlas = new YardSheet();
async function view(page, turn) {
	const rig = { reach: 0, clearance: 0, frames: [], paths: [], drops: [] };
	for (let pose = 0; pose <= 16; pose += 0.5) {
		const { data, paths, feeder, ox, oy, cut: relief, left, right } = await page.evaluate(
			async ([pose, turn]) => (await import('/pallet-modem.js')).modem(pose, turn), [pose, turn],
		);
		const raw = PNG.sync.read(Buffer.from(data, 'base64'));
		raw.data.fill(0, raw.width * 4 * (raw.height - 36));
		const image = raster(raw, 6, 'crane view ' + turn + ' pose ' + pose);
		const alphaAt = (x, y) => image.data[(y * image.width + x) * 4 + 3];
		// A painted pixel on the frame's edge means the render window cut the rig.
		for (let x = 0; x < image.width; x++) assert(!alphaAt(x, 0), `crane view ${turn} pose ${pose} clipped at top`);
		for (let y = 0; y < image.height; y++)
			assert(!alphaAt(0, y) && !alphaAt(image.width - 1, y), `crane view ${turn} pose ${pose} clipped at row ${y}`);
		const strands = paths.map(path => path.at(-2) + ox);
		const matches = (cut, sample) => {
			if (strands.some(x => ![x - 1, x, x + 1].some(u => alphaAt(u, sample)))) return false;
			for (let x = left; x < right; x++)
				for (let y = 0; y < 4; y++)
					if (alphaAt(x, sample + y) !== alphaAt(x, cut - 1)) return false;
			return true;
		};
		// Use a section well below the truss, rings and any overlapping
		// hardware as the repeat. Match the split to its jacket silhouette.
		const sample = turn ? Math.min(image.height - 12, relief + 132) : relief;
		let cut = relief;
		while (cut < sample && !matches(cut, sample)) cut++;
		assert(matches(cut, sample), `drop seam in view ${turn} pose ${pose} at ${cut}`);
		if (turn) for (const path of paths) {
			const x = path.at(-2), column = x + ox;
			const offset = alphaAt(column, sample) ? 0 : alphaAt(column - 1, sample) ? -1 : 1;
			for (let i = path.length - 2; i >= 0 && path[i] === x; i -= 2) path[i] += offset;
		}
		// Split below the strain relief, clear of the turntable. Extrude
		// this pose's own cross-section into a tile the floor repeats down
		// to the bottom of the screen.
		const tail = new PNG({ width: right - left, height: 16 });
		for (let y = 0; y < tail.height; y++) PNG.bitblt(image, tail, left, sample + y % 4, tail.width, 1, 0, y);
		for (let y = cut; y < image.height; y++)
			image.data.fill(0, (y * image.width + left) * 4, (y * image.width + right) * 4);
		const drop = atlas.add(tail);
		const cell = atlas.add(image);
		for (const frame of [drop, cell]) {
			frame[4] += 80 - ox;
			frame[5] += 122 - oy;
		}
		drop[4] += left;
		drop[5] += cut;
		rig.drops.push(drop);
		rig.feeder = feeder;
		rig.reach = Math.max(rig.reach, -cell[4]);
		rig.clearance = Math.max(rig.clearance, 16 - cell[5]);
		rig.frames.push(cell);
		rig.paths.push(paths);
		for (const path of paths) {
			const x = path.at(-2);
			assert(x >= drop[4] && x < drop[4] + drop[2], `strand ${x} outside ${drop[4]}..${drop[4] + drop[2] - 1} in view ${turn} pose ${pose}`);
			for (let i = path.length - 2; i >= 0 && path[i + 1] >= drop[5]; i -= 2)
				assert.equal(path[i], x, 'suspended fiber bent');
		}
	}
	return rig;
}
let rig;
try {
	const page = await artStudio(browser);
	rig = await view(page, 0);
	rig.views = [];
	for (const turn of [1, 2, 3]) rig.views.push(await view(page, turn));
} finally {
	await browser.close();
}
const sheet = atlas.pack(2048);
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(sprite)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), JSON.stringify(rig));
} else {
	writeFileSync(sprite, PNG.sync.write(sheet));
	writeFileSync(manifest, JSON.stringify(rig) + '\n');
}
