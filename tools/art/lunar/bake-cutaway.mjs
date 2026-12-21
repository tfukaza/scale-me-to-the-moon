// The cutaway halves share both a camera and a pixel grid. A separate native
// stock bake keeps the module silhouette legible on the construction palette.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { raster } from './raster.mjs';
import { YardSheet } from './yard-sheet.mjs';

// Use the actual cargo outlines and their bottom-centre registration. Sweep
// the two loads under every tool pose, including a press closing early.
const width = 104,
	height = 112;
function silhouettes() {
	// Only solid paint counts towards clearances. The soft rim can cross a lip.
	const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
	return [
		[224, 28, 0],
		[224, 28, 132],
		[296, 24, 0],
	].map(([sy, rise, sx]) => {
		const offsets = [];
		for (let y = 0; y < 36; y++)
			for (let x = 0; x < 44; x++)
				if (cargo.data[(sx + x + (sy + y) * cargo.width) * 4 + 3] === 255) offsets.push(x - 22 + width * (y - rise));
		assert.ok(offsets.length, 'Missing cargo silhouette at ' + sy);
		return offsets;
	});
}

function checkChamber(frame, loads, axisZ, front, name) {
	for (let t = -24; t <= 24; t++) {
		const x = 52 + (axisZ ? -t : t);
		const y = 80 - 15 + Math.round((t * 7) / 12);
		const p = x + y * width;
		if (!front) {
			// The previous chamber owns the exact entrance seam at t = -24.
			if (t > -24) assert.ok(frame.data[p * 4 + 3], 'Broken slide in ' + name);
			continue;
		}
		for (const offsets of loads) {
			let hidden = 0;
			for (const offset of offsets) if (frame.data[(p + offset) * 4 + 3]) hidden++;
			assert.ok(hidden * 3 <= offsets.length, 'Obscured cargo in ' + name + ' at step ' + t);
		}
	}
}

// The scanner travels about 26 native pixels. One shared static layer
// plus the pixels that differ from it preserves the exact depth-tested
// view without duplicating the whole bed at every scanner or press position.
function packSweep(pack, frames) {
	const common = new PNG({ width, height });
	for (let i = 0; i < common.data.length; i += 4) {
		const color = frames[0].data.readUInt32BE(i);
		if (!(color & 255) || !frames.every((f) => f.data.readUInt32BE(i) === color)) continue;
		common.data.writeUInt32BE(color, i);
		for (const f of frames) f.data.writeUInt32BE(0, i);
	}
	// A fixed support can have no moving pixels on the rear pass.
	const moving = frames.some((frame) => frame.data.some((b, i) => i % 4 === 3 && b));
	return (moving ? [common, ...frames] : [common]).map((image) => {
		const rect = pack.add(image);
		// YardSheet uses a (80,122) camera. Module cells use (52,80).
		rect[4] += 80 - 52;
		rect[5] += 122 - 80;
		return rect;
	});
}

export async function cutawaySheets(page, dim, fixedStock, checkHead) {
	const loads = silhouettes();
	const variants = ['filter', 'assemble', 'clone', 'a', 'b', 'both', 'unwired', 'store'];
	const baseHeight = height * variants.length * 2;
	const stock = new PNG({ width: 160, height: 44 });
	async function bake(index, phase, axisZ, layer, sweep, variant = variants[index]) {
		const args = [variant === 'store' ? 4 : Math.min(index, 3), phase, axisZ, variant, layer, sweep];
		const label = 'Cutaway ' + variant + '/' + phase + '/' + layer + (axisZ ? ' Z' : ' X');
		const frame = await stableFrame(
			page,
			async ([row, phase, axisZ, route, layer, sweep, reverse]) => {
				const { cutawayFrame } = await import('/pallet-cutaway.js');
				return cutawayFrame(row, phase, axisZ, route, layer, reverse, sweep);
			},
			args,
			sweep === undefined ? label : label + '/sweep=' + sweep,
		);
		if (layer !== 'stock') {
			checkChamber(frame, loads, axisZ, layer === 'front', label);
			checkHead(frame, label);
		}
		return frame;
	}
	const pack = new YardSheet();
	const motion = {};
	for (const [tool, count] of [
		['filter', 28],
		['assemble', 16],
		['clone', 30],
		['store', 11],
		['a', 18],
		['b', 18],
		['both', 18],
		['solo', 18],
		['soloB', 18],
	]) {
		const index = variants.indexOf(tool === 'solo' ? 'a' : tool === 'soloB' ? 'b' : tool);
		const cells = motion[tool] = { back: [], front: [] };
		for (const layer of ['back', 'front']) {
			for (const axisZ of [false, true]) {
				// Clone has two overlapping strokes across a full cycle.
				// Reuse the opening cell at rest. The other tools reverse.
				const cycle = tool === 'clone';
				const sweep = [];
				for (let n = 0; n < count; n++) {
					const t = n / (cycle ? count : count - 1);
					const frame = await bake(index, t >= 0.9 ? 3 : 1, axisZ, layer, t, tool);
					if (layer === 'front')
						assert(!sweep.some((p) => p.data.equals(frame.data)), 'Duplicate ' + tool + ' position ' + n);
					sweep.push(frame);
				}
				const row = packSweep(pack, sweep);
				if (cycle && row.length > 1) row.push(row[1]);
				cells[layer].push(row);
			}
		}
	}
	const appendix = pack.pack(width * 14);
	for (const { rect } of pack.cells) rect[1] += baseHeight;
	const atlas = new PNG({ width: appendix.width, height: baseHeight + appendix.height });
	PNG.bitblt(appendix, atlas, 0, 0, appendix.width, appendix.height, 0, baseHeight);
	// The fixed platform has a separate palette order, including
	// Store and Echo. Use the installed machines for both palettes.
	for (const [cell, index] of [0, 1, 2, 5, 7].entries()) {
		const icon = await bake(index, 0, false, 'stock');
		if (index !== 7) PNG.bitblt(icon, stock, 0, 0, 40, 44, 40 * cell, 0);
		const fixed = ['filter', 'assemble', 'store', 'clone', 'echo', 'both'].indexOf(variants[index]);
		PNG.bitblt(icon, fixedStock, 0, 0, 40, 44, 40 * fixed, 0);
	}
	for (const axisZ of [false, true]) {
		for (let i = 0; i < variants.length; i++) {
			const y = (i + (axisZ ? variants.length : 0)) * height;
			for (const [j, layer] of ['back', 'front'].entries()) {
				const x = j * 7 * width;
				const poses = [];
				for (let phase = 0; phase < 6; phase++) {
					const frame = await bake(i, phase, axisZ, layer);
					if (j && variants[i] !== 'unwired') {
						assert.ok(
							!poses.some((f) => frame.data.equals(f)),
							'Missing stroke ' + variants[i] + '/' + phase,
						);
						poses.push(frame.data);
					}
					PNG.bitblt(frame, atlas, 0, 0, width, height, x + phase * width, y);
				}
				dim(x, y, width, height, x + width * 6, y, atlas);
			}
		}
	}
	const sheets = [
		['../../../app/static/machines/pallet-cutaway.png', atlas],
		['../../../app/static/machines/pallet-cutaway-stock.png', stock],
		['../../../app/static/machines/pallet-fittings.png', await fittingSheet(page, dim)],
		['../../../app/static/machines/pallet-coupling.png', await couplingSheet(page, dim)],
		['../../../app/static/machines/pallet-support.png', await supportSheet(page)],
	];
	return { sheets, motion };
}

export async function supportSheet(page) {
	const catalog = readFileSync('../../../app/src/lib/game/placeables/catalog.ts', 'utf8');
	const rise = Number(/platformDeck = \{[^}]*\bstorey: ([\d.]+)/.exec(catalog)?.[1]);
	assert.ok(rise > 0, 'Missing server platform storey height');
	const sheet = new PNG({ width: 320, height: 160 });
	for (const row of [0, 1]) for (let facing = 0; facing < 4; facing++) {
		const frame = await stableFrame(
			page,
			(args) => import('/pallet-support.js').then((m) => m.supportFrame(...args)),
			[row, facing, rise],
			(row ? 'Jack riser ' : 'Corner truss ') + facing,
		);
		const x = facing * 80, y = row * 80;
		PNG.bitblt(frame, sheet, 0, 0, 80, 80, x, y);
	}
	return sheet;
}

async function couplingSheet(page, dim) {
	const sheet = new PNG({ width: 256, height: 192 });
	for (const axisZ of [false, true]) {
		for (const front of [false, true]) {
			const y = 48 * (Number(axisZ) * 2 + Number(front));
			const poses = [];
			for (let state = 0; state < 3; state++) {
				const frame = await stableFrame(
					page,
					(args) => import('/pallet-coupling.js').then((m) => m.couplingFrame(...args)),
					[state, axisZ, front],
					'Coupling ' + [state, axisZ, front].join('/'),
				);
				assert.ok(!poses.some((p) => frame.data.equals(p)), 'Missing coupling state ' + state);
				poses.push(frame.data);
				PNG.bitblt(frame, sheet, 0, 0, 64, 48, 64 * state, y);
			}
			dim(0, y, 64, 48, 192, y, sheet);
		}
	}
	return sheet;
}

// A coincident face can change the selected colour of an entire art pixel
// when model order changes. Compare supersamples *before* palette reduction.
export async function stableFrame(page, render, args, label, checkDepth = true) {
	const sample = async (reverse) =>
		PNG.sync.read(Buffer.from(await page.evaluate(render, [...args, reverse]), 'base64'));
	const source = await sample(false);
	if (checkDepth && process.argv.includes('--verify')) {
		const reversed = await sample(true);
		assert.ok(source.data.equals(reversed.data), 'Order-dependent depth in ' + label);
	}
	return raster(source, 6, label);
}

async function fittingSheet(page, dim) {
	const sheet = new PNG({ width: 72 * 16, height: 56 * 4 + 36 });
	for (const axisZ of [false, true]) {
		const hoists = [];
		for (let pose = 0; pose <= 12; pose++) {
			const frame = await stableFrame(page,
				(args) => import('/pallet-fittings.js').then((m) => m.hoistFrame(...args)),
				[pose, axisZ], 'Hoist ' + pose);
			assert.ok(!hoists.some(p => p.equals(frame.data)), 'Missing hoist stroke ' + pose);
			hoists.push(frame.data);
			PNG.bitblt(frame, sheet, 0, 0, 36, 36, (Number(axisZ) * 16 + pose) * 36, 56 * 4);
		}
		const faces = [];
		for (let index = 0; index < 32; index++) {
			const x = (index % 16) * 72;
			const y = ((axisZ ? 2 : 0) + Math.floor(index / 16)) * 56;
			if (index === 31) {
				dim(x - 72, y, 72, 56, x, y, sheet);
				continue;
			}
			if (index === 22 || index === 29) {
				dim(x - 6 * 72, y, 72, 56, x, y, sheet);
				continue;
			}
			const frame = await stableFrame(
				page,
				(args) => import('/pallet-fittings.js').then((m) => m.fittingFrame(...args)),
				[index, axisZ],
				'Fitting ' + index,
			);
			if (index < 16) {
				assert.ok(!faces.some((p) => p.equals(frame.data)), 'Missing selector pin ' + index);
				faces.push(frame.data);
			}
			PNG.bitblt(frame, sheet, 0, 0, 72, 56, x, y);
		}
	}
	return sheet;
}
