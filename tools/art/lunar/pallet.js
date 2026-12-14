// Cargo is cast with the release camera. One 28-unit indexing pitch is just
// under 20 by 12 floor pixels. Y is elevation in the workshop.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const paint = 0x436984,
	edge = 0xa3bcc1,
	gold = 0xce8b42,
	brass = 0xb96837;
const tape = [0x1dafa0, 0xff8d22, 0xab7adb];
const badges = [0x70f9df, 0xffab45, 0xdaaaff];

function emblem(m, x, z, h, k, r) {
	// A die-cut plate on the front-facing wall. Keep the negative space
	// between the round, triangular and square seals when colour is off.
	m.block(x, z, h - r - 1.2, 2 * r + 2.4, 0.9, 2 * r + 2.4, dark);
	const sides = [4, 20, 3][k];
	// Cut the skew into this face only, leaving a diamond distinguishable
	// from a circle at the native scale of the oblique front wall.
	const face = new T.CircleGeometry(r, sides, Math.PI / 2);
	face.applyMatrix4(new T.Matrix4().makeShear(0.47, 0, 0, 0, 0, 0));
	m.part(face, x, z + 0.51, h - (k === 2 ? 0.65 : 0), lamp(badges[k]));
}

function carton(m, key, revised, y = 0) {
	const { block, box } = m;
	block(0, 0, y, 15.6, 15.6, 12.2, 0x6a4936);
	for (let j = -1; j <= 1; j++) {
		block(0, 0, y + 5.2 + j * 2.95, 16, 16, 2.8, j === 0 ? 0xd49a5e : 0xbe8147);
		block(j * 5.3, 0, y + 12.2, 5.15, 15.9, 0.7, 0xe2b370);
	}
	for (const sign of [-1, 1]) {
		for (const side of [-1, 1]) block(sign * 7, side * 7, y + 0.7, 2.5, 2.5, 11.3, 0xd8a761);
		block(0, 0, y + (sign < 0 ? 0 : 10.2), 16.5, 16.5, 2, 0xe0ac65);
		block(sign * 8.3, 0, y, 0.65, 5, 12.9, tape[key]);
		block(0, sign * 8.25, y + 2, 4.3, 0.65, 11, tape[key]);
	}
	block(0, 0, y + 12.9, 16.6, 5, 0.5, tape[key]);
	block(0, 0, y + 12.9, 4.3, 16.5, 0.5, tape[key]);
	emblem(m, 0, 8.95, y + 6.6, key, 4.7);
	if (revised) {
		// A raised two-stripe seal stands high enough to see from the dock.
		block(3.5, -4, y + 13, 8, 7, 2.1, brass);
		box(3.5, -1.5, y + 13.3, 10, 2, 9, lamp(0xf44c3e));
		for (const delta of [-2.2, 2.2]) box(3.5 + delta, -0.3, y + 14.4, 2, 0.6, 6.5, lamp(0xfff8d6));
	}
}

function message(m, key, write) {
	// Low-profile courier case. A sealed request carries a slip of paper,
	// distinct from a full-height record returned by a store.
	const { block, box, shaft } = m;
	block(0, 0, 0, 11.8, 11.8, 7, 0xa46737);
	block(0, 0, 0, 12.3, 12.3, 1.2, 0x855439);
	block(0, 0, 6, 12.3, 12.3, 1.5, 0xe4b475);
	for (const x of [-4.7, 4.7]) {
		block(x, 0, 7.5, 2, 12.3, 0.35, tape[key]);
		block(x, 6.15, 0, 2, 0.4, 7.8, tape[key]);
	}
	block(6.1, 0, 0, 0.4, 2.5, 7.5, tape[key]);
	box(0, 6.45, 1.1, 7, 0.38, 5.4, lamp(0xffefd1));
	if (write) {
		box(-0.4, 6.72, 4.9, 4.8, 0.14, 0.85, lamp(0x5d3930));
		shaft(2.1, 6.94, 2.4, 1.52, 0.7, 0xe54238);
	} else {
		for (const side of [-1, 1]) {
			const crease = box(side * 1.65, 6.71, 3.8, 4, 0.18, 1.25, lamp(0x42536b));
			crease.rotation.z = side * 0.6;
		}
	}
}

function skid(m, key, write) {
	const { block, box, shaft } = m;
	block(0, 0, 0, 23.8, 23.8, 1.8, iron);
	for (let i = -2; i <= 2; ++i) shaft(i * 4, 0, 2.3, 1.3, 20.2, pewter);
	for (const s of [-1, 1]) {
		block(0, s * 11, 1.6, 24.1, 2.2, 3.7, paint);
		block(s * 11, 0, 1.6, 2.2, 24.1, 3.7, paint);
		block(0, s * 11, 5.3, 24.6, 2.5, 0.9, edge);
		block(s * 11, 0, 5.3, 2.5, 24.6, 0.9, edge);
		for (const side of [-1, 1]) block(s * 10.6, side * 10.6, 0, 3.6, 3.6, 5.3, nickel);
	}
	box(12.2, 0, 1.3, 0.7, 13, 3.1, lamp(write ? 0xff8e3c : 0x9addf7));
	block(-5.1, 12, 0.7, 12.4, 1.9, 12.4, edge);
	emblem(m, -5.1, 13.3, 6.9, key, 4.5);
}

function socket(m, x, z, open) {
	const { block, shaft, post } = m;
	block(x, z, -4, 27, 27, 2.3, dark);
	for (const sign of [-1, 1]) {
		block(x + sign * 13.3, z, -4, 1.4, 28, 4.6, iron);
		block(x, z + sign * 13.3, -4, 27, 1.4, 4.6, iron);
		block(x + sign * 13.3, z, 0.6, 1.5, 28, 0.5, nickel);
		block(x, z + sign * 13.3, 0.6, 27, 1.5, 0.5, nickel);
	}
	if (!open) {
		block(x, z, -1.5, 25.2, 25.2, 1.1, iron);
		for (let i = -2; i <= 2; i++) block(x, z + i * 3.2, -0.4, 11, 1.4, 0.4, dark);
		return;
	}
	for (let n = -3; n <= 3; n++) shaft(x + n * 3.55, z, -1.1, 1.25, 23.8, n % 2 ? pewter : nickel);
	for (const dx of [-11, 11]) for (const dz of [-11, 11]) post(x + dx, z + dz, -1, 1.3, 1.9, gold);
}

function platform(m, count) {
	const { block, post, shaft, box } = m;
	block(0, 0, -10, 85, 85, 6, iron);
	block(0, 0, -11, 81, 81, 1.1, dark);
	for (const s of [-1, 1]) {
		block(s * 43, 0, -8, 2.1, 88, 9, paint);
		block(0, s * 43, -8, 88, 2.1, 9, paint);
		block(s * 43, 0, 1, 2.2, 88, 1.3, edge);
		block(0, s * 43, 1, 88, 2.2, 1.3, edge);
		for (const i of [-2, -1, 0, 1, 2]) {
			block(i * 14, s * 44, -6, 8, 1.2, 4, dark);
			block(s * 44, i * 14, -6, 1.2, 8, 4, dark);
			for (const dy of [-5.4, -3.3]) {
				block(i * 14, s * 44.7, dy, 7, 0.5, 0.65, pewter);
				block(s * 44.7, i * 14, dy, 0.5, 7, 0.65, pewter);
			}
		}
		for (const t of [-1, 1]) {
			post(s * 42, t * 42, -11, 2.6, 14, iron);
			post(s * 42, t * 42, 3, 2.3, 1.7, gold);
			box(s * 42, t * 42, 4.7, 2.6, 2.6, 1, lamp(0xffda83));
		}
	}
	for (const p of [-40, -21, 0, 21, 40]) {
		post(-42, p, 2, 1, 9, nickel);
		post(p, -42, 2, 1, 9, nickel);
	}
	shaft(-42, 0, 11, 1.18, 82, brass);
	shaft(0, -42, 11, 1.18, 82, brass, true);
	const slots = [
		[-1, -1],
		[0, -1],
		[-1, 0],
		[1, -1],
		[0, 0],
		[-1, 1],
		[1, 0],
		[0, 1],
		[1, 1],
	];
	slots.forEach(([i, j], n) => socket(m, i * 28, j * 28, n < count));
}

// A single stepped casting wraps the elephant's front foot. A ram lifts
// the customer's pallet up to the file pockets. The optional side chamber
// keys into the other face and closes its jaws over a duplicate.
function shelves(m, state) {
	const { block, post } = m;
	const lift = state % 5,
		alarm = state >= 5;
	block(8, 58, -14, 68, 36, 12, paint);
	block(8, 58, -15, 70, 37, 3, dark);
	block(8, 58, -3, 70, 37, 3, edge);
	block(8, 58, 0, 68, 35, 1, iron);
	for (const x of [-21, 4, 39]) {
		post(x, 76, -14, 2, 16, pewter);
		block(x, 76, -5, 4, 2, 3, gold);
	}
	for (const x of [-9, 21]) {
		block(x, 76, -12, 20, 1, 7, dark);
		for (let j = -2; j <= 2; j++) block(x + j * 3, 77, -11, 1, 1, 5, pewter);
	}
	for (const [x, z] of [
		[0, 28],
		[28, 28],
		[28, 0],
		[-9, 60],
		[20, 60],
	]) {
		block(x, z, -10, 28, 28, 11, paint);
		block(x, z, 1, 27, 27, 1, nickel);
		block(x, z, 2, 25, 25, 1, dark);
		if (z === 60 && x > 0) {
			post(x, z, 2, 8, 2 + lift * 2.5, pewter);
			block(x, z, 4 + lift * 2.5, 25, 25, 2, brass);
			block(x, z, 6 + lift * 2.5, 22, 22, 1, iron);
		} else {
			for (const dx of [-10, 10]) block(x + dx, z, 3, 2.5, 20, 1.6, brass);
		}
		for (const t of [-1, 1]) post(x + 12 * t, z + 12, -9, 1.5, 14, pewter);
	}
	// Bell on the front post, outside the falling slip's trajectory.
	block(39, 75, -12, 6, 6, 19, iron);
	post(39, 75, 7, 5, 2, nickel);
	post(39, 75, 9, 4, 8, alarm ? lamp(0xff321d) : 0x6e3932);
	post(39, 75, 17, 3.6, 1, alarm ? lamp(0xffebae) : gold);
}
function chamber({ block, post }, state) {
	const purge = state >= 5;
	const stroke = state % 5;
	const accent = purge ? brass : paint;
	block(57, 16, -12, 33, 52, 15, accent);
	block(57, 16, -13, 34, 53, 3, dark);
	block(57, 16, 3, 34, 53, 2, nickel);
	block(57, 16, 5, 31, 50, 2, iron);
	block(57, 16, 7, 25, 29, 1, dark);
	for (const z of [-6, 38]) {
		post(72, z, -11, 2, 20, nickel);
		block(57, z, 7, 29, 6, 7, accent);
		for (const x of [48, 65]) block(x, z, 14, 3, 4, 1, gold);
	}
	for (const s of [-1, 1]) {
		const z = 16 + s * (16 - stroke * 3.3);
		block(57, z, 8, 25, 5, 6, accent);
		block(57, z, 14, 24, 3, 1, nickel);
	}
	block(74, 16, -9, 1, 24, 9, dark);
	for (const j of [-2, -1, 0, 1, 2])
		block(75, 16 + j * 4, -7, 1, 2, 5, j <= stroke - 2 ? lamp(purge ? 0xff5132 : 0x69f3ba) : pewter);
}
export function bakeCargo(type, index, scale) {
	const [w, h, x, y] =
		type === 'shelf' || type === 'chamber'
			? [160, 112, 80, 44]
			: type === 'dock'
				? [144, 112, 72, 56]
				: [44, 36, 22, type === 'box' ? 28 : 24];
	return releaseFrame(
		(m) => {
			if (type === 'dock') platform(m, index);
			else if (type === 'shelf') shelves(m, index);
			else if (type === 'chamber') chamber(m, index);
			else if (type === 'box') carton(m, index % 3, index >= 3);
			else if (type === 'packet') message(m, index % 3, index >= 3);
			else skid(m, index % 3, index >= 3);
		},
		w,
		h,
		x,
		y,
		scale,
	).data;
}
