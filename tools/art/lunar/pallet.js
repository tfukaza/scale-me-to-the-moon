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

function emblem(m, x, z, h, k, r, plate = dark) {
	// A die-cut plate on the front-facing wall. Keep the negative space
	// between the round, triangular and square seals when colour is off.
	m.block(x, z, h - r - 1.2, 2 * r + 2.4, 0.9, 2 * r + 2.4, plate);
	const sides = [4, 20, 3][k];
	// Cut the skew into this face only, leaving a diamond distinguishable
	// from a circle at the native scale of the oblique front wall.
	const face = new T.CircleGeometry(r, sides, Math.PI / 2);
	face.applyMatrix4(new T.Matrix4().makeShear(0.47, 0, 0, 0, 0, 0));
	m.part(face, x, z + 0.51, h - (k === 2 ? 0.65 : 0), lamp(badges[k])).userData.seal = true;
}

function carton(m, key, revised, y = 0) {
	const { block, box } = m;
	// Folded kraft board. The two leaves meet under a single strip of
	// packing tape. Only that strip and the punched address take key ink.
	block(0, 0, y, 16, 16, 12.1, 0xbc8652);
	block(0, 0, y + 0.12, 16.18, 16.18, 0.95, 0x945831);
	for (const side of [-1, 1]) {
		block(0, side * 4.1, y + 12.1, 16.2, 7.88, 0.94, side < 0 ? 0xd6a46a : 0xe1b579);
		block(side * 8.16, 0, y + 6.7, 0.35, 4.2, 6.51, tape).userData.band = true;
	}
	block(0, 0, y + 13.04, 16.6, 4.2, 0.25, tape).userData.band = true;
	// An off-centre paper waybill on the end panel, with short ink lines.
	box(8.14, 3.4, y + 2.6, 0.36, 6.9, 5.2, lamp(0xf7deb1));
	for (const [h, width] of [[3.7, 2.7], [5.9, 4.7]])
		box(8.44, 5.7 - width / 2, y + h, 0.3, width, 1.06, lamp(0x4a3526));
	emblem(m, 0, 8.95, y + 6.6, key, 4.24, 0x634630);
	if (revised) {
		// A raised two-stripe seal stands high enough to see from the dock.
		block(3.5, -4, y + 13.34, 8, 7, 1.2, 0x895531);
		box(3.5, -1.5, y + 13.3, 10, 2, 9, lamp(0xf44c3e));
		for (const delta of [-2.2, 2.2]) box(3.5 + delta, -0.3, y + 14.4, 2, 0.6, 6.5, lamp(0xfff8d6));
	}
}

// A contact print rides on the near lid of a finished media carton.
// Its own atlas cell keeps the same paper, tape, key and revision underneath.
function filmLabel({ box }) {
	const strip = (x, z, w, d, h, color) => box(x, z, h, w, d, 0.17, lamp(color));
	strip(0, 5.12, 15.4, 5.74, 13.18, 0x192331);
	for (const x of [-4.84, 0, 4.84]) strip(x, 5.12, 3.53, 2.52, 13.39, 0xffe2a2);
	for (const z of [2.96, 7.28])
		for (const x of [-6.3, -3.15, 0, 3.15, 6.3]) strip(x, z, 1.48, 1.16, 13.4, 0xfef6db);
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
	const { block, box } = m;
	// Three weathered stringers and through fork pockets. The gaps between
	// boards stay open all the way through to the deck beneath the pallet.
	for (const x of [-9.8, 0, 9.8]) {
		block(x, 0, 0, 3.45, 23.7, 4.4, 0x694832);
		block(x, 11.9, 0.3, 3.1, 0.45, 3.65, 0x9c734a);
	}
	const pine = [0xbb9f7b, 0x957758, 0xb5946e, 0x937b5f, 0xc1a079];
	for (let i = 0; i < pine.length; i++) {
		const z = (i - 2) * 5.24;
		block(0, z, 4.4, 24.4, 3.07, 1.64, pine[i]);
		block(i % 2 === 0 ? -5.6 : 4.3, z + 0.75, 6.04, 5.8, 0.67, 0.08, 0x865c39);
		for (const x of [-9.8, 9.8]) block(x, z - 0.3, 6.04, 1.34, 1.34, 0.12, 0x493e32);
	}
	// The order strip clips to the outer runner, clear of the fork slots.
	box(11.61, 0, 0.72, 0.8, 13, 3.25, lamp(write ? 0xe17069 : 0x9addf7)).userData.band = true;
	block(-5.1, 12, 0.7, 12.4, 1.9, 12.4, 0xdecaa2);
	emblem(m, -5.1, 13.3, 6.9, key, 4.5, 0x765f48);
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
export function bakeCargo(type, index, scale, mask, reverse = false) {
	const [w, h, x, y] = type === 'dock' ? [144, 112, 72, 56] : [44, 36, 22, type === 'box' || type === 'film' ? 28 : 24];
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			if (type === 'dock') platform(m, index);
			else if (type === 'film') filmLabel(m);
			else if (type === 'fitting') fitting(m, index);
			else if (type === 'box') carton(m, index % 3, index >= 3);
			else if (type === 'packet') message(m, index >= 3);
			else skid(m, index % 3, index >= 3);
			if (type === 'box' || type === 'tray' || type === 'film') {
				for (let i = start; i < scene.children.length; i++)
					scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
			}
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
