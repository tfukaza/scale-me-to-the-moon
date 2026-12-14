import { PNG } from 'pngjs';
import {
	glyphs,
	glyphY,
	hatch,
	paintCell,
	paintRows,
	paintVariants,
} from '../../../app/src/lib/factory/yard-paint.ts';

// Lay paint down on the native steel grid. Distress is baked into the pigment
// and coverage, so a scratched spot reveals the actual deck underneath.
const oxide = [190, 143, 64],
	marine = [108, 162, 187],
	chalk = [189, 182, 151];
function noise(x, y, v) {
	let seed = Math.imul(x + 79 * v, 374761393) + Math.imul(y + 13 * v, 668265263);
	seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
	return ((seed ^ (seed >>> 16)) >>> 0) / 4294967296;
}

function pigment(sheet, x, y, u, v, variant, color, coverage = 1) {
	const grain = noise(u, v, variant);
	const flake = noise(u >> 1, v >> 1, variant + 7);
	const rub = noise(Math.floor((u + v * 1.7) / 10), Math.floor((u - v * 1.7) / 3), variant + 11);
	// A tire scores a thin diagonal through the thicker paint, leaving
	// flecks of the original color in the wheel track.
	const track = Math.abs(((u - v * 1.72 + variant * 9 + 56) % 37) - 18);
	if (grain < 0.03 || (flake < 0.115 && grain < 0.54)) return;
	const fade = track < 1.4 ? 0.43 : track < 3 ? 0.71 : rub < 0.18 ? 0.67 : 1;
	const shade = grain > 0.86 ? 13 : grain < 0.2 ? -18 : flake < 0.37 ? -9 : 0;
	const i = (y * sheet.width + x) * 4;
	for (let k = 0; k < 3; k++) sheet.data[i + k] = color[k] + shade;
	sheet.data[i + 3] = Math.round(242 * coverage * fade);
}

function stamp(sheet, layer, edges, variant) {
	const origin = paintCell(edges, variant, layer);
	const pod = layer === 'allocation' || layer === 'focus';
	const paint = pod ? chalk : layer === 'owned' ? oxide : marine;
	for (let j = 0; j < 28; j++)
		for (let i = 0; i < 48; i++) {
			const a = (i - 23.5) / 48,
				b = (j + 0.5) / 28;
			const x = b + a,
				y = b - a;
			if (x <= 0 || y <= 0 || x >= 1 || y >= 1) continue;
			const depths = [y, 1 - x, 1 - y, x];
			const gx = origin.x + i,
				gy = origin.y + j;
			let weight = 0;
			for (let side = 0; side < 4; side++) {
				if (!(edges & (1 << side))) continue;
				const d = depths[side],
					s = depths[(side + 3) % 4];
				const start = !!(edges & (1 << ((side + 3) % 4))),
					end = !!(edges & (1 << ((side + 1) % 4)));
				const turn = Math.min(start ? s : 1, end ? 1 - s : 1);
				if (pod) {
					// Pairs of short locating brackets. Only mark the perimeter of an
					// allocation, never a divider down the middle of a large workload.
					if (turn < 0.245) continue;
					if (d > 0.245 && d < 0.334)
						weight = Math.max(weight, turn < 0.458 ? 1 : layer === 'focus' ? 0.78 : 0.24);
					continue;
				}
				if (turn < 0.055) continue;
				const corner = turn < 0.42;
				const stripe = layer !== 'spot' || corner || s < 0.31 || (s > 0.48 && s < 0.81);
				if (stripe && d > 0.055 && d < (corner ? 0.26 : layer === 'owned' ? 0.191 : 0.22)) weight = 1;
				if (layer === 'committed' && d > 0.235 && d < 0.308) weight = 1;
				if (layer === 'reserved' && turn < 0.55 && turn > 0.27 && d > 0.27 && d < 0.36) weight = 1;
				// Transverse alignment tees at panel joints.
				if (d < 0.41 && d > 0.105 && ((!start && s < 0.06) || (!end && s > 0.94))) weight = 1;
			}
			if (!pod && !weight) {
				// Small crosshairs at the lane intersections. Rubber and oil are
				// deliberately darker than the existing metal. No colored area fill.
				const dx = Math.min(x, 1 - x),
					dy = Math.min(y, 1 - y);
				if (!edges && Math.min(dx, dy) < 0.036 && Math.max(dx, dy) < 0.155) weight = 0.65;
				else {
					const tyre = Math.abs(((x * 2.1 + y + variant * 0.31) % 1) - 0.5);
					const grain = noise(i, j, variant);
					const alpha = tyre < 0.135 && variant % 3 === 1 ? Math.round(44 * grain) : Math.round(14 * grain);
					sheet.data.set([25, 28, 30, alpha], (gy * sheet.width + gx) * 4);
				}
			}
			if (weight) {
				if (pod && layer === 'allocation') weight *= 0.68;
				// Paint catches the high lip of a plate and breaks at the valley.
				if (Math.min(x, 1 - x, y, 1 - y) < 0.034) weight *= 0.48;
				pigment(sheet, gx, gy, i, j, variant, paint, weight);
			}
		}
}

// Stencils sit flush on the plane. The small gaps keep the counters
// attached to the mask on a zero or eight.
const masks = [
	0b111101101101111, 0b010110010010111, 0b111001111100111, 0b111001111001111, 0b101101111001001, 0b111100111001111,
	0b111100111101111, 0b111001010010010, 0b111101111101111, 0b111101111001111, 0b101101111101101,
];
const symbols = [
	[31, 17, 21, 17, 31],
	[4, 6, 31, 6, 4],
	[14, 17, 31, 31, 31],
	[6, 12, 31, 6, 12],
	[0, 31, 0, 31, 0],
];
function stencil(sheet, index) {
	for (let j = 0; j < 28; j++)
		for (let i = 0; i < 48; i++) {
			const dx = (i - 23.5) / 48,
				dy = (j - 13.5) / 28;
			const u = (dy + dx) * 8,
				v = (dy - dx) * 8;
			const x = Math.floor(u + 1.5),
				y = Math.floor(v + 2.5);
			const symbol = index - glyphs.length;
			if (y < 0 || y >= 5) continue;
			if (symbol < 0) {
				if (x < 0 || x >= 3 || !(masks[index] & (1 << (14 - y * 3 - x)))) continue;
			} else if (symbol < symbols.length) {
				if (x < -1 || x > 3 || !(symbols[symbol][y] & (1 << (3 - x)))) continue;
			} else if (Math.abs(v) > 1.4 || Math.abs(u) > 3.2 || (u + v * 0.68 + 10) % 1.7 > 0.88) continue;
			pigment(sheet, index * 48 + i, glyphY + j, i, j, index, chalk, 0.94);
		}
}
export function yardPaint() {
	const sheet = new PNG({ width: Math.max(paintVariants * 2, hatch + 1) * 48, height: glyphY + 28 });
	for (const layer of paintRows)
		for (let edges = 0; edges < 16; edges++) for (let v = 0; v < paintVariants; v++) stamp(sheet, layer, edges, v);
	for (let i = 0; i <= hatch; i++) stencil(sheet, i);
	return sheet;
}

// Cast concrete panels. Each column of a diamond owns exactly the same
// pixels as the deck below it. Only the two exposed faces get a curb.
export function concrete(rise) {
	const height = 28 + rise;
	const sheet = new PNG({ width: 16 * 48, height: 4 * height });
	for (let variant = 0; variant < 16; variant++) {
		const top = new PNG({ width: 48, height });
		for (let x = 0; x < 48; x++) {
			const half = Math.round(Math.min(x + 0.5, 47.5 - x) * 14 / 24);
			for (let y = 14 - half; y < 14 + half; y++) {
				const grit = noise(x, y, variant);
				const stone = noise(x >> 1, y >> 1, variant + 17);
				const patch = noise(x >> 3, y >> 3, variant + 31);
				const nick = grit < 0.04 ? -15 : grit > 0.967 ? 14 : 0;
				const joint = y === 14 - half ? -20 : y === 13 + half ? 12 : 0;
				const level = 90 + Math.round((grit - 0.5) * 10 + (stone - 0.5) * 8 +
					(patch - 0.5) * 5 + (variant - 8) * 0.7 + nick + joint);
				top.data.set([level - 4, level + 4, level + 8, 255], (y * 48 + x) * 4);
			}
		}
		for (let edge = 0; edge < 4; edge++) {
			PNG.bitblt(top, sheet, 0, 0, 48, height, variant * 48, edge * height);
			for (let x = 0; x < 48; x++) {
				const right = x >= 24;
				if (!(edge & (right ? 1 : 2))) continue;
				const y = 14 + Math.round((right ? 47.5 - x : x + 0.5) * 14 / 24);
				for (let z = 0; z < rise; z++) {
					const joint = x === 0 || x === 47;
					const tone = z === rise - 1 ? 25 : z === 0 ? 122 : right ? 48 : 66;
					const value = tone + Math.round((noise(x, z, variant) - 0.5) * 17) - (joint ? 14 : 0);
					const offset = ((edge * height + y + z) * sheet.width + variant * 48 + x) * 4;
					sheet.data.set([value - 4, value + 4, value + 9, 255], offset);
				}
			}
		}
	}
	return sheet;
}
