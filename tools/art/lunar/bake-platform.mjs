// Regenerate the Node.js foundry sheet with node bake-platform.mjs.
// --verify checks registration, clipping, motion and the checked-in pixels.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, enamel, nearest } from './studio.mjs';
import { cutawaySheets, stableFrame, supportSheet } from './bake-cutaway.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-platform.png';
const stockPath = '../../../app/static/machines/pallet-platform-stock.png';
const stock = new PNG({ width: 240, height: 44 });
const atlas = new PNG({ width: 480, height: 1904 });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let cutaways;
try {
	const page = await artStudio(browser);
	if (process.argv.includes('--supports-only')) {
		saveSheet('../../../app/static/machines/pallet-support.png', await supportSheet(page, dim));
		await browser.close();
		process.exit(0);
	}
	async function bake(row, phase, x, y, w, h, ox, oy, sheet = atlas, size = 1, route = 'both') {
		const frame = await stableFrame(
			page,
			async (args) => (await import('/pallet-platform.js')).platformFrame(...args),
			[row, phase, w, h, ox, oy, size, route],
			'Node.js platform ' + row + '/' + phase + '/' + route,
			row === 'paired' || row === 'clone' || row === 'spindle' || row === 'interlock' || row === 'equalizer',
		);
		PNG.bitblt(frame, sheet, 0, 0, w, h, x, y);
		return frame.data;
	}
	const plinth = await bake('plinth', 0, 0, 1744, 256, 160, 128, 76);
	// The ground floor of a parallel bank has two short return guides
	// instead of a third socket. Same tile origin and spindle as 'three'.
	await bake('paired', 0, 256, 1744, 224, 160, 112, 76);
	const columns = new Set();
	for (let i = 0; i < plinth.length; i += 4) if (plinth[i + 3]) columns.add(i / 4 % 256);
	assert.equal(columns.size, 192, 'Four native tiles must project to 192 pixels');
	await bake('base', 0, 0, 0, 256, 160, 128, 76);
	// The added deck shares its mounting plane with both original sockets.
	// It needs a shorter printer below the front tool, including during service.
	const deck = await bake('three', 0, 0, 1088, 256, 160, 128, 76);
	// The bright hatch cross sits four pixels above its mounting plane.
	for (const [x, y] of [[80, 76], [176, 76], [128, 104]]) {
		for (const dx of [-8, 0, 8])
			assert.ok(deck[4 * (x + dx + (y - 4) * 256)] > 125, 'Misaligned platform socket at ' + x);
	}
	dim(0, 1088, 256, 160, 0, 1248);
	// NGINX shares the two side plates. The third seat carries a return
	// valve, with a fixed identity plate at the back of the chassis.
	await bake('spindle', 0, 416, 1504, 64, 64, 32, 84, atlas, 1, 'nginx');
	const returns = [];
	for (let i = 0; i < 12; i++) {
		const pixels = await bake('equalizer', i, (i % 4) * 104, 1504 + Math.floor(i / 4) * 80, 104, 80, 52, 52);
		assert.ok(!returns.some((p) => pixels.equals(p)), 'Missing equalizer pose ' + i);
		returns.push(pixels);
	}
	// The six registration poses share the same model-space origin as
	// the deck. The maintenance cartridge has its indicator removed.
	const heads = [];
	for (let phase = 0; phase <= 6; phase++) {
		const x = 256 + (phase % 3) * 64;
		const y = 1184 + Math.floor(phase / 3) * 64;
		const pixels = await bake('spindle', phase, x, y, 64, 64, 32, 84);
		assert.ok(!heads.some((h) => pixels.equals(h)), 'Duplicate spindle pose ' + phase);
		heads.push(pixels);
		if (phase === 6) dim(x, y, 64, 64, x, y);
	}
	const printer = [];
	for (let i = 0; i < 7; i++) {
		const x = 256 + (i % 4) * 48;
		const y = 1088 + Math.floor(i / 4) * 48;
		const pixels = await bake('printer', i - 1, x, y, 48, 48, 24, 32);
		// The printer begins at +8. The front shoe extends through +19.
		assert.ok(!pixels.subarray(0, 4 * 48 * 12).some(Boolean), 'Printer touches front module');
		assert.ok(!printer.some((f) => pixels.equals(f)), 'Missing printer pose ' + (i - 1));
		printer.push(pixels);
	}
	dim(304, 1088, 48, 48, 400, 1136);
	await bake('lock', 0, 304, 96, 48, 48, 24, 24);
	dim(0, 0, 256, 160, 0, 640);
	for (let i = 0; i < 2; ++i) await bake('inlet', i, 256 + i * 20, 96, 20, 20, 10, 10);
	for (let i = 0; i < 2; ++i) await bake('interlock', i, 256 + i * 24, 116, 24, 24, 12, 12);
	for (let i = 0; i < 7; ++i)
		await bake('return', i - 1, 256 + (i % 4) * 48, Math.floor(i / 4) * 48, 48, 48, 24, 32);
	for (const [i, row] of ['filter', 'assemble', 'store', 'clone', 'echo'].entries()) {
		// Only Echo still has a closed housing on the fixed platform.
		if (row === 'echo') await bake(row, 0, i * 40, 0, 40, 44, 20, 34, stock, 0.5);
		const frames = [];
		for (let phase = 0; phase <= 5; ++phase) {
			const pixels = await bake(row, phase, 80 * phase, 160 + 96 * i, 80, 96, 40, 72);
			assert.ok(!frames.some((f) => pixels.equals(f)), row + ' missing stroke ' + phase);
			frames.push(pixels);
			if (!phase) maintenance(row, i, pixels, 0, 160 + i * 96);
		}
		if (row === 'clone') {
			for (let phase = 1; phase <= 5; ++phase) {
				const pixels = await bake(row, phase, 80 * (phase - 1), 1408, 80, 96, 40, 72, atlas, 1, 'return');
				assert.ok(!frames.some((f) => pixels.equals(f)), 'Missing return head stroke ' + phase);
				frames.push(pixels);
			}
		}
	}
	// Keep the old mount registration and atlas offsets. Only the six
	// router frames vary with the actual A, B or simultaneous A+B dispatch.
	// This spare cell next to the printer holds the two folded contacts.
	const parked = await bake('router', 0, 400, 48, 80, 96, 40, 72, atlas, 1, 'unwired');
	maintenance('router', 5, parked, 400, 48);
	const branches = [parked];
	assert.ok(!receiver(parked, 7) && !receiver(parked, 51), 'Unwired switch still engaged');
	for (const [i, route] of ['a', 'b', 'both'].entries()) {
		let idle;
		for (let phase = 0; phase < 6; phase++) {
			const pixels = await bake('router', phase, phase * 80, 800 + i * 96, 80, 96, 40, 72, atlas, 1, route);
			assert.ok(!branches.some((f) => pixels.equals(f)), 'Missing switch pose ' + route + '/' + phase);
			// A lamp alone cannot demonstrate which output is connected.
			if (!phase) idle = pixels;
			for (const [side, x] of [
				['a', 7],
				['b', 51],
			]) {
				const raised = route === 'both' || route === side;
				assert.equal(receiver(pixels, x), raised, 'Wrong receiver for ' + route);
				if (phase > 0) assert.equal(moved(pixels, idle, x), raised, 'Wrong arm moved for ' + route);
			}
			branches.push(pixels);
		}
	}
	// Protect the face of the moving indicator on every tier, including
	// the full scanner sweep before cropping out the stationary bed.
	cutaways = await cutawaySheets(page, dim, stock, (tool, label) => {
		for (const [column, row] of [[-48, 0], [48, 0], [0, 28]]) {
			for (let y = 10; y < 41; y++) {
				for (let x = 19; x < 46; x++) {
					if (!heads.some((p) => p[(y * 64 + x) * 4 + 3])) continue;
					const u = x + 20 - column;
					const v = y - 4 - row;
					if (u < 0 || u >= tool.width || v < 0) continue;
					assert.ok(!tool.data[4 * (tool.width * v + u) + 3], 'Tool covers JS head at ' + label);
				}
			}
		}
	});
} finally {
	await browser.close();
}
for (const [file, sheet] of [
	[path, atlas],
	[stockPath, stock],
	...cutaways.sheets,
]) {
	saveSheet(file, sheet);
}

function saveSheet(file, sheet) {
	if (process.argv.includes('--verify')) {
		const actual = PNG.sync.read(readFileSync(file));
		assert.equal(actual.width, sheet.width);
		assert.equal(actual.height, sheet.height);
		assert.ok(sheet.data.equals(actual.data));
	} else {
		const bytes = PNG.sync.write(sheet, { deflateStrategy: 0 });
		if (!existsSync(file) || !bytes.equals(readFileSync(file))) writeFileSync(file, bytes);
	}
}

const motionFile = '../../../app/src/lib/pallet/works/chamber-motion.json';
const json = JSON.stringify(cutaways.motion) + '\n';
if (process.argv.includes('--verify')) assert.equal(readFileSync(motionFile, 'utf8'), json);
else if (!existsSync(motionFile) || readFileSync(motionFile, 'utf8') !== json) writeFileSync(motionFile, json);

// Opaque maintenance masks keep the floor from showing through stacked
// sprites. Only the resting layers need the dim lighting treatment.
function dim(sx, sy, w, h, dx, dy, sheet = atlas) {
	const shadow = new Map();
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const a = 4 * (sx + x + (sy + y) * sheet.width);
			if (!sheet.data[a + 3]) continue;
			const id = sheet.data.readUInt32BE(a);
			if (!shadow.has(id)) {
				const [r, g, b] = sheet.data.subarray(a, a + 3);
				const l = (r + g + b) / 12;
				shadow.set(id, nearest([r * 0.22 + l + 7, g * 0.22 + l + 11, b * 0.22 + l + 18], enamel, 0));
			}
			sheet.data.set(shadow.get(id), 4 * (dx + x + (dy + y) * sheet.width));
		}
}

// The resting pose has a tighter crop than the full stroke.
function maintenance(row, i, pixels, sx, sy) {
	for (let y = 0; y < 96; y++)
		for (let x = 0; x < 80; x++) {
			if (pixels[4 * (y * 80 + x) + 3])
				assert.ok(x >= 4 && x < 76 && y >= 9 && y < 89, row + ' clipped in maintenance');
		}
	dim(sx + 4, sy + 9, 72, 80, 256 + (i % 3) * 72, 640 + Math.floor(i / 3) * 80);
}

// A seated outlet clears the top of a retracted outlet by several pixels.
// Sample each collar away from the shared input and the illuminated plinth.
function receiver(pixels, x) {
	for (let y = 8; y < 26; y++) for (let j = x; j < x + 22; j++) if (pixels[4 * (80 * y + j) + 3]) return true;
	return false;
}
function moved(pixels, idle, x) {
	for (let y = 8; y < 33; y++) {
		const start = 4 * (80 * y + x);
		if (!pixels.subarray(start, start + 88).equals(idle.subarray(start, start + 88))) return true;
	}
	return false;
}
