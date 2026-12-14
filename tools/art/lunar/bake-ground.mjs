// Registration comes from infrastructure.js, mechanics.js and the model
// camera. Work from the rendered steel so every finish keeps the same cast
// bevels, corner bolts and pre-dithered retaining walls.
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { yardPaint, concrete } from './yard-paint.mjs';
import { paintSheet, concreteSheet, curbRise } from '../../../app/src/lib/factory/yard-paint.ts';
import { bayer } from './studio.mjs';
import { out } from './release-catalog.mjs';
import {
	deckVariant, deckTileSheet, deckRepeatSheet, deckShadowSheet,
} from '../../../app/src/lib/factory/deck-sprites.ts';

const { rise } = JSON.parse(readFileSync('../../../app/src/lib/factory/lunar-atlas.json'));
const foundation = PNG.sync.read(readFileSync(out + 'foundation.png'));
const image = (width, height) => new PNG({ width, height });
const at = (im, x, y) => (y * im.width + x) * 4;
const threshold = (x, y) => (bayer[(x & 3) + 4 * (y & 3)] + 0.5) / 16;
const verify = process.argv.includes('--verify');
function publish(url, im) {
	const path = out + url.split('/').pop();
	// Let DEFLATE reuse the exact face runs across distant rows. The
	// repeat is fully covered, so omit its redundant alpha channel.
	if (!verify) writeFileSync(path, PNG.sync.write(im, {
		colorType: url === deckRepeatSheet ? 2 : 6, filterType: 0, deflateStrategy: 0,
	}));
	const actual = PNG.sync.read(readFileSync(path));
	assert.equal(actual.width, im.width, path);
	assert.equal(actual.height, im.height, path);
	assert.ok(actual.data.equals(im.data), path + ' differs from the current bake');
	console.log(path + ' · ' + im.width + '×' + im.height + ' verified');
}

// Oxide, blue steel and cooler zinc finishes around the original #374656.
// Modulate the face most, the bevel a little, and leave the dark outline alone.
const finishes = [
	[51, 66, 83], [61, 75, 89], [55, 71, 87], [48, 63, 78],
	[56, 72, 85], [52, 67, 82], [58, 74, 91], [54, 68, 81],
	[61, 76, 94], [53, 70, 87], [57, 72, 87], [50, 66, 80],
	[58, 73, 85], [56, 70, 87], [52, 65, 80], [55, 71, 85],
];
const steel = [55, 70, 86];
function finish(top, variant) {
	let seed = Math.imul(variant + 132, 0x9e3779b9);
	const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
	const x0 = 10 + random() * 28, y0 = 9 + random() * 10;
	for (let x = 0; x < 48; x++) {
		// A pixel center is owned by just one diamond. The original tiles
		// have a one-pixel skirt that would otherwise overlap the next bevel.
		const half = Math.round(Math.min(x + 0.5, 47.5 - x) * 14 / 24);
		for (let y = 14 - half; y < 14 + half; y++) {
			const p = at(foundation, 2 * 160 + 56 + x, 96 + y);
			const q = at(top, variant * 48 + x, y);
			assert.equal(foundation.data[p + 3], 255);
			const face = foundation.data[p] === steel[0];
			const weight = face ? 1 : foundation.data[p] >= 45 ? 0.45 : 0;
			// A few nicks and one soft worn patch, scored with the grain.
			const scratch = random();
			const u = x - x0, v = y - y0 - (variant & 1 ? 1 : -1) * u * 14 / 24;
			const wear = Math.max(0, 1 - (u * u / 144 + v * v / 15));
			const mark = scratch < 0.009 ? -7 : scratch > 0.989 ? 5
				: wear * 0.7 > threshold(x, y) ? -4 : 0;
			for (let i = 0; i < 3; i++)
				top.data[q + i] = foundation.data[p + i] +
					Math.round(weight * (finishes[variant][i] - steel[i] + mark));
			top.data[q + 3] = 255;
		}
	}
}

function tiles() {
	const sheet = image(16 * 48, 4 * 42);
	for (let col = 0; col < 16; col++) {
		finish(sheet, col);
		for (let edge = 1; edge < 4; edge++) {
			PNG.bitblt(sheet, sheet, col * 48, 0, 48, 28, col * 48, edge * 42);
			// Use the same vertical strips as the GPU wall textures.
			for (let x = 0; x < 48; x++) {
				const east = x >= 24;
				if (!(edge & (east ? 1 : 2))) continue;
				const y = 14 + Math.round((east ? 47.5 - x : x + 0.5) * 14 / 24);
				PNG.bitblt(foundation, sheet, (east ? 3 : 4) * 160 + 56 + x, 96 + y, 1, 14,
					col * 48 + x, edge * 42 + y);
			}
		}
	}
	for (let edge = 0; edge < 4; edge++)
		for (let col = 0; col < 16; col++) {
			let area = 0;
			for (let y = 0; y < 42; y++)
				for (let x = 0; x < 48; x++) {
					const q = at(sheet, col * 48 + x, edge * 42 + y);
					area += sheet.data[q + 3] / 255;
				}
			const walls = (edge & 1) + (edge >> 1);
			assert.equal(area, 48 * 14 + walls * 24 * 14, 'gap in deck edge');
		}
	return sheet;
}

// One rectangular period contains two 16×16 parallelograms of tiles.
// Wrap each texel, including the tiles cut by both seams at the corners.
function repeat(sheet) {
	const im = image(16 * 48, 16 * 28);
	for (let row = 0; row < 16; row++)
		for (let col = 0; col < 32; col++) {
			const offset = deckVariant(col, row) * 48;
			for (let y = 0; y < 28; y++)
				for (let x = 0; x < 48; x++) {
					const p = at(sheet, offset + x, y);
					if (!sheet.data[p + 3]) continue;
					const u = ((col - row) * 24 - 24 + x + im.width) % im.width;
					const v = ((col + row) * 14 + y) % im.height;
					const q = at(im, u, v);
					assert.equal(im.data[q + 3], 0, 'overlapping tiles');
					sheet.data.copy(im.data, q, p, p + 4);
				}
		}
	for (let i = 3; i < im.data.length; i += 4) assert.equal(im.data[i], 255, 'gap in deck repeat');
	return im;
}

// Unproject onto the contact plane and measure distance to the closest
// point on the plate, including the model's four-unit corner chamfers.
function distance(x, y, size) {
	const a = Math.abs((x + y * 24 / 14) / Math.SQRT2);
	const b = Math.abs((y * 24 / 14 - x) / Math.SQRT2);
	let u = Math.min(a, size / 2), v = Math.min(b, size / 2);
	if (u + v > size - 4) {
		u = Math.min(size / 2, Math.max(size / 2 - 4, (a - b + size - 4) / 2));
		v = size - 4 - u;
	}
	return Math.hypot(a - u, b - v);
}

function shadows() {
	const sheet = image(384, 128);
	const mount = rise + 6 * Math.sqrt(1 - (14 / 24) ** 2);
	for (const [col, size, lift, radius] of [[0, 101, 0, 19], [1, 68, mount, 12]]) {
		for (let y = 0; y < 128; y++)
			for (let x = 0; x < 192; x++) {
				const u = x + 0.5 - 96, v = y + 0.5 - 76 + lift;
				// Tight contact plus a longer penumbra opposite the key light.
				const contact = Math.max(0, 1 - distance(u, v, size) / (radius * 0.55));
				const shade = Math.max(0, 1 - distance(u - radius * 0.17, v - 0.8, size) / radius);
				const level = Math.floor(contact * 2.5 + shade * shade * 2 + threshold(x, y));
				if (!level) continue;
				assert.ok(x > 0 && x < 191 && y > 0 && y < 127, 'clipped shadow');
				sheet.data.set([6, 13, 23, level * 42], at(sheet, col * 192 + x, y));
			}
	}
	return sheet;
}

const sheet = tiles();
publish(deckTileSheet, sheet);
publish(deckRepeatSheet, repeat(sheet));
publish(deckShadowSheet, shadows());
publish(paintSheet, yardPaint());
publish(concreteSheet, concrete(curbRise));
