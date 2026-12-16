// Flight computer. A flywheel behind the open hexagonal casing drives a slotted
// crosshead. The cartridge comes out of a floor well and leaves by the same lift.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { ease, lamp, tau } from './mechanics.js';
import { finish } from './clockwork.js';

const iron = 0x313638,
	gun = 0x454a4d,
	black = 0x181b20,
	steel = 0x6c7471;
const pine = 0x29483e,
	sage = 0x557d67,
	edge = 0x708a74;
const oxide = 0x8b4338,
	nickel = 0xb7b4a9,
	polish = 0xe4ded1;
const rise = 12 / Math.cos(Math.asin(14 / 24));

// Author tangent coordinates on the six faces. The whole model is turned into
// the orthographic workbench camera before projection and shadowing.
function facets(m) {
	function face(angle, offset, r, y, width, depth, height, color) {
		const mesh = m.box(
			Math.sin(angle) * r + Math.cos(angle) * offset,
			Math.cos(angle) * r - Math.sin(angle) * offset,
			y,
			width,
			depth,
			height,
			color.isMaterial ? color : finish(color),
		);
		mesh.rotation.y = angle;
	}
	const hex = (y, r, h, c) => {
		m.hex(0, 0, y, r, h, c).rotation.y = Math.PI / 6;
	};
	return { face, hex };
}
function support(m, tier) {
	// Square raised socket meets the existing three-by-three foundation.
	const { face, hex } = facets(m);
	hex(6, 40, 3, black);
	hex(9, 40, 2, steel);
	for (let n = 0; n < tier - 1; n++) {
		const y = 10 + n * rise;
		hex(y, 39, rise, iron);
		for (let i = -1; i <= 1; i++) {
			const a = (i * tau) / 6;
			face(a, 0, 33.8, y + 1, 37, 1, rise - 2, pine);
			face(a, 0, 34.4, y + 2, 32, 1, rise - 4, sage);
			face(a, 0, 35, y + 5, 26, 0.8, 4, black);
			for (let j = -2; j <= 2; j++) face(a, j * 5, 35.6, y + 6, 3, 1, 1.5, j === 0 ? lamp(0x97debb) : steel);
			for (const sign of [-1, 1]) face(a, sign * 17.8, 35, y, 2, 2.6, rise, steel);
			face(a, 0, 34, y + rise - 1, 39, 2, 1, nickel);
		}
	}
}

function casing(m, vent, alarm) {
	const { face, hex } = facets(m);
	hex(10, 40, 8, gun);
	hex(17, 40.5, 3.5, oxide);
	hex(20.5, 40, 2, black);
	hex(22, 39.5, 4, pine);
	// A hollow enclosure. Its near lip hides the package as the elevator drops.
	for (let i = 0; i < 6; i++) {
		const a = (i * tau) / 6;
		face(a, 0, 32.35, 25, 37.2, 4.4, 21, pine);
		face(a, 0, 30, 26, 34, 1.2, 19, iron);
		face(a, 0, 34.8, 21, 37, 1.4, 24, sage);
		face(a, 0, 35.6, 21, 36, 0.35, 1.15, edge);
		face(a, 0, 32.5, 45, 39, 5.6, 1.6, black);
		face(a, 0, 32.5, 46.6, 38.5, 6.2, 2.6, steel);
		face(a, 0, 32.5, 49.2, 37.5, 5.6, 0.9, nickel);
		for (const side of [-1, 1]) {
			face(a, side * 14.5, 32.7, 50, 1.5, 1.5, 0.5, gun);
			if (i === 0 || i === 1 || i === 5)
				for (const y of [14, 24, 42]) face(a, side * 16, 35.75, y, 1.3, 0.85, 1.3, nickel);
		}
	}
	// Six louvers on one cover, with a spring-loaded relief flap.
	face(0, -5, 35.8, 24, 17, 0.7, 18, pine);
	for (let j = 0; j < 5; j++) {
		const y = 25 + j * 3.35;
		face(0, -5, 36.4, y, 14, 1.4, 1.95, black);
		face(0, -5, 36.8 + vent, y + 1.7, 14, 2, 1.1, edge);
	}
	face(0, 10, 36.4, 26, 8, 3.6, 11, gun);
	face(0, 10, 38.4, 26.6, 7, 1.4, 10, nickel);
	face(0, 10, 39.2, 30.8, 5, 1, 3, alarm ? lamp(0xff5742) : black);
	for (const x of [8, 12]) {
		m.post(x, 37.4, 10, 1.1, 16, steel);
		m.post(x, 37.4, 23, 1.35, 3, nickel);
	}
	// Coolant returns on the service faces, visible down to the deck ferrule.
	for (const sign of [-1, 1]) {
		const a = (sign * tau) / 6;
		face(a, 0, 36.5, 31, 12, 5, 11, gun);
		face(a, 0, 39.1, 32, 10, 1.2, 9, steel);
		for (const offset of [-3, 3]) face(a, offset, 40, 34, 1.7, 1.3, 1.7, nickel);
		const x = sign * 33.5;
		m.tube(
			[
				[x, 20, 33],
				[x + sign * 2, 21, 32],
				[x + sign * 2, 21, 14],
				[x, 20, 10],
				[x - sign * 4, 18, 9],
			],
			1.55,
			iron,
		);
		for (const y of [15, 27]) m.post(x + sign * 2, 21, y, 2.1, 2.6, nickel);
		face(a, -sign * 13, 35.3, 10, 4, 4, 9, steel);
		face(a, -sign * 13, 35.3, 19, 4, 4, 1, nickel);
	}
	// The floor ends before the front elevator. A true opening lets the descending
	// package disappear without slicing it or painting a screen-space mask.
	m.block(-9, -3, 25, 34, 40, 6, gun);
	m.block(16, -14, 25, 17, 17, 6, iron);
	m.block(16, 23, 25, 16, 5, 6, iron);
	m.block(11, 7, 25.9, 22, 21, 0.5, black);
	// A pump, return manifold and two coolant lines support the rear bearing.
	m.block(-14, 8, 31, 19, 8, 5, iron);
	for (const x of [-20, -13]) {
		m.tube(
			[
				[x, -18, 41],
				[x, -16, 37],
				[x, -5, 36],
				[x, 6, 37],
				[x, 8, 34],
			],
			1.55,
			steel,
		);
		m.post(x, 8, 35, 2.9, 2, nickel);
	}
	m.shaft(-15, 12, 35, 4, 5, gun);
	m.shaft(-15, 14, 35, 2, 1.5, steel);
	for (const off of [0, 4, 8]) m.block(-20 + off, 19, 31, 2, 5, 4, steel);
	m.tube(
		[
			[15, -14, 39],
			[20, -14, 39],
			[23, -10, 41],
			[23, -5, 40],
			[19, -4, 35],
		],
		1.5,
		steel,
	);
	for (const x of [0, 22]) m.block(x, 7, 26, 2.2, 22, 5, steel);
}

function processor(m, pose, cargo) {
	const active = pose >= 0,
		alarm = pose === -2;
	const travel = active ? ease(pose / 6) - ease((pose - 18) / 6) : 0;
	const turn = active ? tau * ease((pose - 3) / 18) : 0;
	casing(m, alarm ? 3 : pose === -3 ? 1 : 0, alarm);
	const cx = -14,
		z = -17,
		h = 58;
	const pinX = cx + 8 * Math.sin(turn),
		pinY = h + 8 * Math.cos(turn);
	// Bearings recessed behind a silver crank disc. The follower is constrained
	// vertically by the right column. Its slot absorbs the horizontal component.
	m.block(-14, -23, 31, 14, 9, 30, gun);
	m.shaft(cx, z - 2, h, 6, 12, gun);
	m.shaft(cx, z, h, 15, 6, black);
	m.shaft(cx, z + 3, h, 14, 2, polish);
	m.shaft(cx, z + 4, h, 11.5, 1.8, 0xa09e92);
	m.shaft(cx, z + 5, h, 5, 1.5, gun);
	for (let j = 1; j < 4; j++) {
		const a = turn + (j * tau) / 4;
		m.shaft(cx + 8 * Math.sin(a), z + 5, h + 8 * Math.cos(a), 2.2, 1, iron);
	}
	m.shaft(cx, z + 6, h, 3, 2, nickel);
	m.block(7, -11, 30, 14, 11, 10, iron);
	for (const x of [3, 11]) {
		m.post(x, -10, 38, 2.1, 34, nickel);
		m.post(x, -10, 38, 3, 4, steel);
		m.post(x, -10, 65, 3, 6, gun);
	}
	m.block(7, -10, 71, 18, 10, 5, steel);
	m.block(7, -10, 76, 18, 10, 1, nickel);
	for (const x of [1, 13]) m.post(x, -10, 77, 1.4, 1.2, iron);
	m.block(7, -9, pinY - 4, 14, 10, 8, gun);
	m.block(7, -4, pinY - 3, 13, 1.4, 6, nickel);
	for (const dy of [-4, 2]) m.block(-10, -9, pinY + dy, 31, 4, 2, polish);
	for (const x of [-25, 1]) m.block(x, -9, pinY - 3, 2, 4, 6, steel);
	m.shaft(pinX, -9, pinY, 2.05, 9, nickel);
	m.shaft(pinX, -4, pinY, 3, 1.5, gun);
	m.shaft(pinX, -3, pinY, 1.45, 1.4, polish);
	// Cantilever die. The lower face touches the top of the cartridge at pose 12.
	m.strut([7, -5, pinY], [11, 8, pinY], 3.8, steel, 6);
	m.post(11, 8, pinY - 4, 5, 6, iron);
	m.post(11, 8, pinY + 2, 3.5, 1.75, nickel);
	m.post(11, 8, pinY + 3.75, 2.35, 0.5, alarm ? lamp(0xff5742) : active ? lamp(0x83eac2) : black);
	m.block(11, 8, pinY - 5, 13, 10, 1.3, nickel);
	const deck = 13 + 22 * travel;
	m.block(11, 8, deck - 3, 18, 16, 3, steel);
	if (active && cargo === 'receipt') {
		// The die meets a platen. A paper counterfoil feeds out of its
		// front slot, clear of the die, then descends behind the near lip.
		m.block(11, 7, deck, 14, 11, 9, iron);
		m.block(11, 7, deck + 9, 15, 12, 1, steel);
		m.block(11, 14, deck, 17, 3, 3, black);
		const paper = 9 + 7 * ease((pose - 4) / 4);
		m.box(11, 14, deck + 3, 14, 0.9, paper - 3, lamp(0xf3ead5));
		for (const line of [3, 6])
			m.box(11, 14.55, deck + paper - line, 10, 0.2, 1.45, lamp(iron));
		if (pose >= 12) m.box(13, 14.55, deck + paper - 10, 5, 0.2, 2.8, lamp(0x176346));
	} else if (active && cargo === 'read') {
		// A read arrives with an open tray. The scanner meets its raised side
		// guides. Only the customer dock shows the contents of a later reply.
		m.block(11, 8, deck, 16, 13, 2.5, steel);
		m.block(11, 8, deck + 2.5, 13, 11, 1, black);
		for (const x of [4.5, 17.5]) {
			m.block(x, 8, deck + 2, 3, 13, 7, 0x497697);
			m.block(x, 8, deck + 9, 3, 13, 1, polish);
		}
		for (const z of [2.5, 13.5]) m.block(11, z, deck + 2, 11, 2, 2, 0x86cce4);
	} else if (active) {
		m.block(11, 8, deck, 16, 13, 8.6, iron);
		m.block(11, 8, deck + 0.6, 15.8, 13.6, 7.6, 0xb4bdb9);
		m.block(11, 8, deck + 8.6, 16, 13, 1.4, polish);
		for (const x of [6, 16]) {
			m.block(x, 8, deck + 0.5, 2, 14, 9.6, oxide);
			m.block(x, 8, deck + 10.1, 2, 13, 0.2, 0xe85239);
		}
	}
}
export function bakeProcessor(pose, tier, cargo) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			if (tier) support(m, tier);
			else processor(m, pose, cargo);
			for (let i = start; i < scene.children.length; i++) {
				const mesh = scene.children[i];
				mesh.position.applyAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4);
				mesh.rotateOnWorldAxis(new T.Vector3(0, 1, 0), Math.PI / 4);
			}
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
