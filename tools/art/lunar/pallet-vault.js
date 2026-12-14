// Orthographic stacker crane. Its carriage, fork and the two shelf mouths
// are all dimensioned in the same space as the request pallet.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, ivory, lamp, ease, panel } from './mechanics.js';
const blue = 0x478bc4,
	cobalt = 0x2f5a91,
	navy = 0x18365a,
	rim = 0x80bad7,
	bronze = 0xce793d,
	gold = 0xffb759;
const pockets = [
	[17, 31, 58],
	[17, 31, 25],
];
const inlet = [-39, 45, 8],
	copy = [42, -24, 13];
const project = ([x, z, h]) => projectPoint(x, z, h);
const height = 96;
const width = 160,
	depth = 176,
	ox = 80,
	oy = 122,
	scale = 6;
function arch(extra) {
	const w = 41 + extra,
		s = new T.Shape();
	s.moveTo(-w, -2);
	s.lineTo(-w, 0);
	s.bezierCurveTo(-w, 20 + extra, w, 20 + extra, w, 0);
	s.lineTo(w, -2);
	s.closePath();
	return s;
}
// A cast ivory sign sits on the blank side of the engine house.
function relief(m) {
	const { profile, shaft } = m;
	const s = new T.Shape();
	s.moveTo(-17, 6);
	s.bezierCurveTo(-14, 19, -4, 18, 2, 15);
	s.bezierCurveTo(14, 16, 20, 11, 20, -2);
	s.lineTo(20, -13);
	s.lineTo(13, -13);
	s.lineTo(11, -5);
	s.lineTo(5, -5);
	s.lineTo(4, -13);
	s.lineTo(-3, -13);
	s.lineTo(-4, -1);
	s.lineTo(-10, 0);
	s.bezierCurveTo(-13, -10, -24, -10, -26, 7);
	s.lineTo(-23, 8);
	s.bezierCurveTo(-20, 0, -18, 0, -17, 6);
	s.closePath();
	profile(s, 40, -1, 58, 1.4, 0xfff4d9, true);
	const ear = new T.Shape();
	ear.moveTo(-5, 12);
	ear.bezierCurveTo(10, 22, 14, 6, 5, 0);
	ear.lineTo(-3, 1);
	ear.lineTo(-5, 12);
	profile(ear, 41.7, -1, 58, 1, navy, true);
	// The solid fan sits back inside its dark enamel border.
	profile(ear, 42.8, -2, 59, 1, 0xa1d4f4, true).scale.set(0.75, 0.78, 1);
	shaft(42, 10, 65, 2.2, 2.4, dark, true);
	m.strut([42, 9, 59], [42, 17, 56], 2.4, ivory, 12, 0.4);
}
function housing(m) {
	const { block, post, profile, box, shaft, ring } = m;
	// One sill. Nothing projects beyond the corners of the floor sockets.
	block(0, 0, 0, 81, 80, 4, iron);
	block(0, 0, 4, 80, 78, 3, cobalt);
	block(0, -13, 7, 76, 50, 87, navy);
	block(0, 12, 8, 74, 2, 86, dark);
	for (const x of [-35, 35]) {
		block(x, 2, 4, 6, 76, 90, cobalt);
		block(x, 2, 92, 8, 78, 2, pewter);
	}
	// The front is open through both stories. Two chrome guides carry the fork.
	for (const x of [-32, -5]) {
		block(x, 14, 7, 7, 3, 83, iron);
		post(x, 18, 6, 2.1, 86, nickel);
		for (const h of [8, 82]) post(x, 18, h, 3.4, 5, bronze);
	}
	for (let i = 0; i < 11; i++) block(-19, 15, 12 + i * 7, 10, 2, 2, pewter);
	for (const [x, z, h] of pockets) {
		block(x, 14, h, 29, 3, 25, 0x462d1d);
		for (const j of [0, 1, 2]) box(x - 7, 20, h + 3 + j * 6, 13, 1, 1.5, lamp(0xb27d4a));
		block(x, z - 3, h - 5, 33, 28, 4, iron);
		block(x, z, h - 1, 27, 20, 1, pewter);
		for (const j of [-1, 1]) block(x + j * 13, z, h, 1.4, 22, 3, cobalt);
		block(x, 15, h + 23, 29, 6, 2, cobalt);
		box(x - 4, 34, h + 24, 21, 3, 1.5, lamp(0xffd58e));
		block(x - 4, 34, h + 25.5, 22, 4, 2, cobalt);
	}
	// Solid wall and a raised enamel panel on the equipment side.
	block(37, 0, 7, 3, 75, 85, blue);
	profile(panel(0, 0, 65, 55, 6), 38, 0, 58, 1.1, navy, true);
	profile(panel(0, 0, 61, 51, 4), 39.2, 0, 58, 0.6, cobalt, true);
	for (const z of [-26, 26]) for (const h of [37, 79]) shaft(40, z, h, 1.18, 1.5, nickel, true);
	relief(m);
	block(39, 0, 27, 2, 73, 2, rim);
	block(39, 0, 24, 2, 73, 3, navy);
	for (let j = 0; j < 6; j++) {
		block(39, 24 - j * 5, 9, 1.8, 3, 12, iron);
		block(40, 24 - j * 5, 9, 1.4, 1, 12, nickel);
	}
	// A continuous round roof with rolled ribs and an arched fascia.
	profile(arch(0), 0, -38, height, 79, blue);
	for (const z of [-38, -12, 14, 40]) profile(arch(0.9), 0, z, height, 2, cobalt);
	for (const z of [-37, -11, 15, 41]) profile(arch(1), 0, z, height, 1, z === 41 ? gold : rim);
	profile(arch(-2), 0, 42, height, 1.5, cobalt);
	for (let j = -2; j <= 2; j++) {
		const h = 8 - Math.abs(j) * 2;
		block(j * 6, 44, height, 3.4, 1, h, navy);
		block(j * 6 - 1.7, 44, height, 1, 1, h, blue);
	}
	for (const z of [-25, 0, 25]) {
		block(41.6, z, 92, 2, 22, 3, iron);
		box(42.8, z, 93, 1, 17, 1.5, lamp(0xbce7f1));
	}
	// A recessed roller well in the bottom left corner receives queued requests.
	const [x, z] = inlet;
	block(x, z, 0, 20, 20, 5, cobalt);
	for (const j of [-1, 1]) block(x + j * 10, z, 4, 2, 20, 5, pewter);
	for (let j = -2; j <= 2; j++) shaft(x + j * 4, z, 6, 2, 18, j % 2 ? nickel : iron);
	block(x, z + 10, 1, 21, 2, 5, iron);
	block(x, z + 11, 5, 20, 1, 1, bronze);
	// Steel eyelets at the sill of the copy hatch
	shaft(39, -24, 14, 10, 2, iron, true);
	ring(40, -24, 14, 8, 1.5, nickel, 'x');
}
function pose(n, slot) {
	const t = n / 36,
		h = pockets[slot][2];
	const up = ease(t / 0.31) - ease((t - 0.72) / 0.28);
	const deck = 8 + up * (h - 15);
	const reach = ease((t - 0.31) / 0.26);
	const extend = reach - ease((t - 0.62) / 0.1);
	const pick = 2.8 * (ease((t - 0.23) / 0.08) - ease((t - 0.57) / 0.05));
	const table = [-18, 31, deck];
	const record = [-18 + 35 * reach, 31, reach === 1 ? h + pick : deck + 7 + pick];
	return { record, table, extend, pick, up };
}
export const vaultTransfer = { from: pose(0, 0).record, to: copy };
function carriage(m, { table, extend, pick, up }) {
	const { block, shaft, post, box, wheel } = m;
	const [x, z, h] = table;
	for (const j of [-1, 1]) {
		post(x + j * 13, 18, h - 4, 3.1, 9, bronze);
		block(x + j * 12, 26, h - 5, 4, 23, 5, pewter);
		block(x + j * 12, 26, h, 4, 23, 1, bronze);
	}
	block(x, z, h - 6, 30, 25, 4, navy);
	block(x, z, h - 2, 31, 26, 2, pewter);
	block(x, z + 13, h - 6, 31, 2, 6, bronze);
	block(x, z + 14, h - 4, 25, 1, 3, dark);
	for (let j = -2; j <= 2; j++) box(x + j * 4, z + 15, h - 4, 2, 1, 2, lamp(up > 0.1 ? 0xffcf75 : 0x8de1db));
	block(x, 20, h, 25, 3, 7, iron);
	for (const j of [-1, 1]) {
		block(x + 17.5 * extend, z + j * 7, h + 3 + pick, 19 + 35 * extend, 3.2, 2.5, gold);
		block(x + 35 * extend, z + j * 7, h + 5 + pick, 17, 3.2, 1.2, nickel);
	}
	// The winch turns as the hoist winds up. Its cable terminates on the shoe.
	post(-35, 45, h, 1.4, 101 - h, nickel);
	block(-32, 31, 91, 19, 25, 8, cobalt);
	shaft(-32, 33, 103, 10, 22, navy);
	for (let i = -2; i <= 2; i++) shaft(-32, 32 + i * 3.5, 103, 10.5, 2.2, i === -2 || i === 2 ? bronze : pewter);
	shaft(-32, 43, 103, 11.2, 3, cobalt);
	wheel(-32, 45, 103, 10, 12, bronze, up * 5);
	shaft(-32, 48, 103, 2.5, 1.5, gold);
}
function face(m, hot) {
	const { block, box, profile, shaft } = m;
	for (const x of [-37, 37]) {
		block(x, 40, 7, 5, 4, 71, navy);
		block(x, 42, 8, 3, 2, 70, blue);
		block(x - 1.5, 43, 8, 1, 1, 70, rim);
		for (const h of [6, 72]) block(x, 40, h, 7, 8, 5, cobalt);
	}
	for (const [x, z, h] of pockets) {
		block(x, z + 11, h - 4, 33, 3, 5, cobalt);
		block(x, z + 12, h + 1, 32, 1, 1.7, nickel);
		for (const s of [-1, 1]) block(x + s * 13, z + 12, h - 4, 3, 2, 5, bronze);
	}
	block(18, 39, 5, 34, 4, 14, cobalt);
	block(18, 42, 7, 28, 2, 9, navy);
	for (let j = -3; j <= 3; j++) block(18 + j * 3.5, 43, 7, 1.5, 1, 9, pewter);
	profile(panel(0, 0, 13, 20, 3), -37, 42, 49, 3, iron);
	for (const h of [43, 51]) box(-37, 45, h, 7.5, 1, 5, lamp(hot ? 0xff4a2c : 0x92e8c6));
	shaft(35, 44, 86, 2, 1, nickel);
}
function module(m, index) {
	const { block, box, shaft } = m;
	if (index === 0) {
		// Two cyan braces across the solid wall distinguish follower storage.
		for (const h of [27, 84]) {
			block(40, 0, h, 4, 72, 5, navy);
			box(42, 0, h + 1, 1, 72, 3, lamp(0x6cf1d9));
		}
		return;
	}
	if (index >= 11) return face(m, index === 12);
	const phase = (index - 1) % 5,
		purge = index >= 6;
	const [x, z, h] = copy;
	block(x, z, 1, 20, 27, 8, cobalt);
	block(x, z, 9, 22, 26, 2, nickel);
	block(x, z, 11, 20, 25, 2, dark);
	for (const j of [-1, 1]) {
		const p = z + j * (11 - phase * 1.8);
		block(x, p, h, 22, 4, 5, purge ? bronze : blue);
		block(x, p, h + 5, 22, 4, 1, nickel);
	}
	for (let j = 0; j < 5; j++)
		box(x + 10, z - 8 + j * 4, 3, 1, 2.4, 4, j <= phase ? lamp(purge ? 0xff935e : 0x6af3cb) : iron);
}
export function vault(index, frame) {
	const state = pose(frame, index);
	const data = releaseFrame(
		(m) => {
			housing(m);
			carriage(m, state);
		},
		width,
		depth,
		ox,
		oy,
		scale,
	).data;
	return {
		data,
		table: project(state.table),
		record: project(state.record),
		pockets: pockets.map(project),
		inlet: project(inlet),
		copy: project(copy),
	};
}
export function attachment(index) {
	return releaseFrame(
		(m) => {
			module(m, index);
		},
		width,
		depth,
		ox,
		oy,
		scale,
	).data;
}
