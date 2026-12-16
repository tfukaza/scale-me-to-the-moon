// Reuse the campaign Node.js spindle, plus four model-space miniatures.
// Run after bake-platform. --verify checks contact, stroke and native pixels.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, enamel, nearest } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-local.png';
const manifest = '../../../app/src/lib/pallet/works/local-machine.json';
const platform = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-platform.png'));
const atlas = new YardSheet();
const frames = { deck: [], brake: [], spindle: [], icons: {}, machines: {} };

// Same opaque maintenance paint as the modular platform.
function dim(cell) {
	const shaded = new PNG({ width: cell.width, height: cell.height });
	const colors = new Map();
	for (let i = 0; i < cell.data.length; i += 4) {
		if (!cell.data[i + 3]) continue;
		const rgb = cell.data.readUInt32BE(i);
		if (!colors.has(rgb)) {
			const [r, g, b] = cell.data.subarray(i, i + 3);
			const l = (r + g + b) / 12;
			colors.set(rgb, nearest([r * 0.22 + l + 7, g * 0.22 + l + 11, b * 0.22 + l + 18], enamel, 0));
		}
		shaded.data.set(colors.get(rgb), i);
	}
	return shaded;
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const bake = (id, phase = 0, icon = false) => stableFrame(
		page,
		(args) => import('/pallet-local.js').then((m) => m.localFrame(...args)),
		[id, phase, icon], 'Local ' + id + '/' + phase + (icon ? ' stock' : ''),
	);
	for (const id of ['empty', 'deck']) {
		const deck = await bake(id);
		for (const source of [deck, dim(deck)]) {
			const cell = atlas.add(source);
			// The wider chassis camera keeps the existing spindle and jig origins.
			cell[4] -= source.width / 2 - 80;
			assert.deepEqual([cell[2], cell[4], cell[3] + cell[5]], [192, -96, 56], '4×4 local deck');
			frames.deck.push(cell);
		}
	}
	for (let phase = 0; phase <= 4; phase++) {
		const cell = atlas.add(await bake('brake', phase));
		cell[4] -= 24;
		frames.brake.push(cell);
	}
	for (let phase = 0; phase < 7; phase++) {
		const cell = new PNG({ width: 160, height: 176 });
		// The shared 64×64 frame registers (32,84) on a raised back plate.
		PNG.bitblt(platform, cell, 256 + (phase % 3) * 64, 1184 + Math.floor(phase / 3) * 64,
			64, 64, 80 - 32 - 8, 122 - 84 - 16);
		frames.spindle.push(atlas.add(cell));
	}
	for (const [id, rise] of Object.entries({ ffmpeg: 5, blender: 5, celery: 2, sqlite: 1 })) {
		const icon = atlas.add(await bake(id, 0, true));
		// The stock model has its own 48×40 camera, independent of zoom.
		icon[4] += 80;
		icon[5] += 122;
		frames.icons[id] = icon;
		const poses = (frames.machines[id] = []);
		const add = (image) => {
			const cell = atlas.add(image);
			cell[5] += rise;
			assert(cell[4] >= -52 && cell[4] + cell[2] <= 52, id + ' outside the socket');
			poses.push(cell);
		};
		const cells = [];
		for (let phase = 0; phase < 24; phase++) {
			const image = await bake(id, phase);
			if (phase) assert(!cells.at(-1).data.equals(image.data), id + ' frozen at ' + phase);
			cells.push(image);
		}
		add(dim(cells[0]));
		// Preserve the exact depth-tested output without repeating the
		// stationary cabinet on every step of a stroke.
		const cabinet = new PNG({ width: 160, height: 176 });
		for (let i = 0; i < cabinet.data.length; i += 4) {
			const ink = cells[0].data.readUInt32BE(i);
			if (!(ink & 255) || !cells.every((cell) => cell.data.readUInt32BE(i) === ink)) continue;
			cabinet.data.writeUInt32BE(ink, i);
			for (const cell of cells) cell.data.writeUInt32BE(0, i);
		}
		add(cabinet);
		for (const cell of cells) add(cell);
	}
} finally {
	await browser.close();
}

const sheet = atlas.pack(768);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
