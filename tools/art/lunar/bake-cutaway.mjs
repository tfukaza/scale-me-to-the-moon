// The cutaway halves share both a camera and a pixel grid. A separate native
// stock bake keeps the module silhouette legible on the construction palette.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { raster } from './raster.mjs';

// Use the actual cargo outlines and their bottom-centre registration. Sweep
// the two loads under every tool pose, including a press closing early.
const width = 104,
	height = 112;
function silhouettes() {
	const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
	return [
		[224, 28, 0],
		[224, 28, 132],
		[296, 24, 0],
	].map(([sy, rise, sx]) => {
		const offsets = [];
		for (let y = 0; y < 36; y++)
			for (let x = 0; x < 44; x++)
				if (cargo.data[(sx + x + (sy + y) * cargo.width) * 4 + 3]) offsets.push(x - 22 + width * (y - rise));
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

export async function cutawaySheets(page, dim) {
	const loads = silhouettes();
	const variants = ['filter', 'assemble', 'clone', 'a', 'b', 'both', 'unwired', 'store'];
	const atlas = new PNG({ width: width * 14, height: height * variants.length * 2 });
	const stock = new PNG({ width: 160, height: 44 });
	async function bake(index, phase, axisZ, layer) {
		const args = [variants[index] === 'store' ? 4 : Math.min(index, 3), phase, axisZ, variants[index], layer];
		const label = 'Cutaway ' + variants[index] + '/' + phase + '/' + layer + (axisZ ? ' Z' : ' X');
		return stableFrame(
			page,
			(args) => import('/pallet-cutaway.js').then((m) => m.cutawayFrame(...args)),
			args,
			label,
		);
	}
	for (const [cell, index] of [0, 1, 2, 5].entries()) {
		const icon = await bake(index, 0, false, 'stock');
		PNG.bitblt(icon, stock, 0, 0, 40, 44, 40 * cell, 0);
	}
	for (const axisZ of [false, true]) {
		for (let i = 0; i < variants.length; i++) {
			const y = (i + (axisZ ? variants.length : 0)) * height;
			for (const [j, layer] of ['back', 'front'].entries()) {
				const x = j * 7 * width;
				const poses = [];
				for (let phase = 0; phase < 6; phase++) {
					const frame = await bake(i, phase, axisZ, layer);
					checkChamber(frame, loads, axisZ, j === 1, variants[i] + '/' + phase);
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
	return [
		['../../../app/static/machines/pallet-cutaway.png', atlas],
		['../../../app/static/machines/pallet-cutaway-stock.png', stock],
		['../../../app/static/machines/pallet-fittings.png', await fittingSheet(page, dim)],
		['../../../app/static/machines/pallet-coupling.png', await couplingSheet(page, dim)],
		['../../../app/static/machines/pallet-support.png', await supportSheet(page, dim)],
	];
}

async function supportSheet(page, dim) {
	const sheet = new PNG({ width: 512, height: 512 });
	for (const front of [false, true]) {
		const y = front ? 256 : 0;
		const frame = await stableFrame(
			page,
			(args) => import('/pallet-support.js').then((m) => m.supportFrame(...args)),
			[front],
			'Node support ' + (front ? 'front' : 'rear'),
		);
		PNG.bitblt(frame, sheet, 0, 0, 256, 256, 0, y);
		dim(0, y, 256, 256, 256, y, sheet);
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
	const sheet = new PNG({ width: 72 * 16, height: 56 * 4 });
	for (const axisZ of [false, true]) {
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
