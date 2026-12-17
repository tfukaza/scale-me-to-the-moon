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
const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
const atlas = new YardSheet();
const frames = { deck: [], brake: [], spindle: [], icons: {}, machines: {}, press: [[]] };

// The two short rows follow the 44 × 36 request slip and its (22,24)
// contact. Only metal nearer than the slip is restored after painting it.
const masks = new PNG({ width: 768, height: 72 });
async function pressSeat(page, image, phase, rise) {
	const sample = (reverse) => page.evaluate(
		async (args) => (await import('/pallet-local.js')).localFrame(...args),
		['celery', phase, false, reverse, true],
	);
	const { mount: [dx, dy], data } = await sample(false);
	const mask = PNG.sync.read(Buffer.from(data, 'base64'));
	if (process.argv.includes('--verify')) {
		const reversed = PNG.sync.read(Buffer.from((await sample(true)).data, 'base64'));
		assert(mask.data.equals(reversed.data), 'Order-dependent local press mask ' + phase);
	}
	const left = (phase % 12) * 44, top = Math.floor(phase / 12) * 36;
	const ox = 80 + dx - 22, oy = 122 + dy - 24;
	frames.press.push([dx, dy + rise - 16, left, top]);
	let visible = 0;
	for (let y = 0; y < 36; y++) for (let x = 0; x < 44; x++) {
		const pixel = 4 * ((296 + y) * cargo.width + x);
		if (!cargo.data[pixel + 3]) continue;
		let open = 0;
		for (let v = 0; v < 6; v++) for (let u = 0; u < 6; u++)
			if (mask.data[4 * (((oy + y) * 6 + v) * mask.width + (ox + x) * 6 + u)]) open++;
		if (open >= 15) {
			if (cargo.data[pixel + 3] === 255) visible++;
			continue;
		}
		const source = 4 * ((oy + y) * image.width + ox + x);
		masks.data.writeUInt32BE(image.data.readUInt32BE(source), 4 * ((top + y) * masks.width + left + x));
	}
	if (phase === 1 || phase === 23) assert(visible > 0 && visible < 70, 'Slip missed the lip at ' + phase);
	if (phase >= 5 && phase <= 19) assert(visible > 70, 'Hidden slip at press ' + phase);
}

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
			if (id === 'celery' && phase) await pressSeat(page, image, phase, rise);
			// While the die is still, the elevator or falling slip may be
			// the only moving part. Require a distinct registered position.
			if (phase && cells.at(-1).data.equals(image.data)) {
				assert(id === 'celery', id + ' frozen at ' + phase);
				assert.notDeepEqual(frames.press[phase].slice(0, 2), frames.press[phase - 1].slice(0, 2));
			}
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

const hardware = atlas.pack(masks.width);
const sheet = new PNG({ width: masks.width, height: hardware.height + masks.height });
PNG.bitblt(hardware, sheet, 0, 0, hardware.width, hardware.height, 0, 0);
PNG.bitblt(masks, sheet, 0, 0, masks.width, masks.height, 0, hardware.height);
for (const seat of frames.press) if (seat.length) seat[3] += hardware.height;
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
