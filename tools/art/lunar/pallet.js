// Cargo is cast with the release camera. One 28-unit indexing pitch is just
// under 20 by 12 floor pixels. Y is elevation in the workshop.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const paint = 0x436984,
	edge = 0xa3bcc1,
	rail = 0xa1a39b,
	steel = 0x66534d;
const tape = 0x1dafa0;
const badges = [0x70f9df, 0xff9a92, 0xdaaaff];

function emblem(m, x, z, h, k, r) {
	// A die-cut plate on the front-facing wall. Keep the negative space
	// between the round, triangular and square seals when colour is off.
	m.block(x, z, h - r - 1.2, 2 * r + 2.4, 0.9, 2 * r + 2.4, dark);
	const sides = [4, 20, 3][k];
	// Cut the skew into this face only, leaving a diamond distinguishable
	// from a circle at the native scale of the oblique front wall.
	const face = new T.CircleGeometry(r, sides, Math.PI / 2);
	face.applyMatrix4(new T.Matrix4().makeShear(0.47, 0, 0, 0, 0, 0));
	m.part(face, x, z + 0.51, h - (k === 2 ? 0.65 : 0), lamp(badges[k])).userData.seal = true;
}

function carton(m, key, revised, y = 0) {
	const { block, box } = m;
	block(0, 0, y, 15.6, 15.6, 12.2, 0x464343);
	for (let j = -1; j <= 1; j++) {
		block(0, 0, y + 5.2 + j * 2.95, 16, 16, 2.8, j === 0 ? 0x858e92 : 0x6b767b);
		block(j * 5.3, 0, y + 12.2, 5.15, 15.9, 0.7, 0xc3c6bd);
	}
	for (const sign of [-1, 1]) {
		for (const side of [-1, 1]) block(sign * 7, side * 7, y + 0.7, 2.5, 2.5, 11.3, 0x465560);
		block(0, 0, y + (sign < 0 ? 0 : 10.2), 16.5, 16.5, 2, 0xb0b0a7);
		block(sign * 8.3, 0, y, 0.65, 5, 12.9, tape).userData.band = true;
		block(0, sign * 8.25, y + 2, 4.3, 0.65, 11, tape).userData.band = true;
	}
	block(0, 0, y + 12.9, 16.6, 5, 0.5, tape).userData.band = true;
	block(0, 0, y + 12.9, 4.3, 16.5, 0.5, tape).userData.band = true;
	emblem(m, 0, 8.95, y + 6.6, key, 4.7);
	if (revised) {
		// A raised two-stripe seal stands high enough to see from the dock.
		block(3.5, -4, y + 13, 8, 7, 2.1, steel);
		box(3.5, -1.5, y + 13.3, 10, 2, 9, lamp(0xf44c3e));
		for (const delta of [-2.2, 2.2]) box(3.5 + delta, -0.3, y + 14.4, 2, 0.6, 6.5, lamp(0xfff8d6));
	}
}

function message(m, write) {
	// Low-profile courier case. A sealed request carries a slip of paper,
	// distinct from a full-height record returned by a store.
	const { block, box, shaft } = m;
	block(0, 0, 0, 11.8, 11.8, 7, 0x757474);
	block(0, 0, 0, 12.3, 12.3, 1.2, 0x473f3c);
	block(0, 0, 6, 12.3, 12.3, 1.5, 0xb5b7ae);
	for (const x of [-4.7, 4.7]) {
		block(x, 0, 7.5, 2, 12.3, 0.35, tape).userData.band = true;
		block(x, 6.15, 0, 2, 0.4, 7.8, tape).userData.band = true;
	}
	block(6.1, 0, 0, 0.4, 2.5, 7.5, tape).userData.band = true;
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

export function skid(m, key, write) {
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
	box(12.2, 0, 1.3, 0.7, 13, 3.1, lamp(write ? 0xe17069 : 0x9addf7)).userData.band = true;
	block(-5.1, 12, 0.7, 12.4, 1.9, 12.4, edge);
	emblem(m, -5.1, 13.3, 6.9, key, 4.5);
}

// An editor's paper docket sits in a steel sleeve on the right corner.
// The steel tracking clamps ride the two front pallet rails. Both parts
// fit the smaller slip carrier at the socket and on the dispatch deck.
function fitting({ block, box }, kind) {
	const small = kind >= 2;
	const r = small ? 6 : 11;
	if (kind % 2) {
		const x = r - 0.5,
			z = small ? -1 : -3;
		block(x, z, 0, 3, 4, 13, iron);
		const plate = (u, d, h, w, thick, height, color) => {
			const part = box(x + (u + d) * Math.SQRT1_2, z + (d - u) * Math.SQRT1_2, h, w, thick, height, lamp(color));
			part.rotation.y = Math.PI / 4;
		};
		const base = small ? 5 : 10;
		plate(0, 1, base, 11, 2, 14, 0x172736);
		plate(0, 2.2, base + 1, 9, 1, 12, 0xfff0c7);
		plate(-2, 3.6, base + 3, 2.4, 1, 8, 0x142235);
		for (const y of [3, 6, 9]) plate(0, 3, base + y, 5.8, 1, 1.55, 0x142235);
		return;
	}
	const n = small ? 4 : 7;
	for (const side of [-1, 1]) {
		const led = lamp(0xc8e8dc);
		const x = side * r;
		block(x, r, 0, 4, 4, 7, steel);
		box(x, r, 6, 4, 4, 2, led);
		box(x - side * (n / 2), r, 5, n, 3, 3, led);
		box(x, r - n / 2, 5, 3, n, 3, led);
		box(x, r + 2, 1, 3, 1, 5, led);
	}
	// A central cross bar locks both clips to the stiles.
	block(0, r + 1, 0, 2 * r, 1.5, 2, rail);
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
	for (const dx of [-11, 11]) for (const dz of [-11, 11]) post(x + dx, z + dz, -1, 1.3, 1.9, rail);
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
			post(s * 42, t * 42, 3, 2.3, 1.7, rail);
			box(s * 42, t * 42, 4.7, 2.6, 2.6, 1, lamp(0xffda83));
		}
	}
	for (const p of [-40, -21, 0, 21, 40]) {
		post(-42, p, 2, 1, 9, nickel);
		post(p, -42, 2, 1, 9, nickel);
	}
	shaft(-42, 0, 11, 1.18, 82, steel);
	shaft(0, -42, 11, 1.18, 82, steel, true);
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

const muted = lamp(0);
const enamel = new T.MeshStandardMaterial({ color: 0xcdcdcd, roughness: 0.63, metalness: 0.14 });
export function bakeCargo(type, index, scale, mask) {
	const [w, h, x, y] = type === 'dock' ? [144, 112, 72, 56] : [44, 36, 22, type === 'box' ? 28 : 24];
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			if (type === 'dock') platform(m, index);
			else if (type === 'fitting') fitting(m, index);
			else if (type === 'box') carton(m, index % 3, index >= 3);
			else if (type === 'packet') message(m, index >= 3);
			else skid(m, index % 3, index >= 3);
			if (!mask) return;
			// Keep all occluders and original shadows in the registered material pass.
			for (const mesh of scene.children.slice(start)) {
				mesh.material = !mesh.userData[mask] ? muted
					: mask === 'seal' || type === 'tray' ? lamp(0xffffff) : enamel;
			}
		},
		w,
		h,
		x,
		y,
		scale,
	).data;
}
