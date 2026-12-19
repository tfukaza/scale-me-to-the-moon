import * as T from 'three';
import { redisKeys } from './storage.js';
import { vaultTransfer } from './pallet-vault.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, lamp, ease } from './mechanics.js';
import { rollerPitch, rollers } from './roller-bed.js';
// The shallow cache is a refrigerated holding cabinet with two condenser
// fans. Its gantry lowers a local copy onto a pallet under the open shelf.
const enamel = 0x387777,
	lip = 0x709999,
	recessed = 0x203c40,
	sill = 0x5d625f,
	wall = 0x315858,
	bracket = 0x98968b,
	steel = 0xbfc3b9;
const slots = [
	[-17, 29, 41],
	[16, 29, 41],
];
const inlet = [-39, 45, 8],
	output = [42, -22, 13],
	table = [-11, 35, 9];
const project = (p) => projectPoint(...p);
function condenser({ block, profile, post, ring, shaft, box, tube }, spin) {
	// Flat-faced pressed casing. The shoulder clears the lifting head at
	// full travel. The fans sit down in circular wells under welded covers.
	const cap = new T.Shape();
	cap.moveTo(-40, 0);
	for (const [x, h] of [
		[-40, 9],
		[-34, 15],
		[34, 15],
		[40, 9],
		[40, 0],
	])
		cap.lineTo(x, h);
	cap.closePath();
	profile(cap, 0, -39, 67, 76, enamel);
	for (const z of [-37, 28]) {
		profile(cap, 0, z, 67.8, 5, sill);
		for (const x of [-30, 30]) post(x, z + 2.5, 82.8, 1.3, 1, steel);
	}
	for (const x of [-17, 17]) {
		block(x, 0, 82, 32, 48, 1.25, wall);
		block(x, 0, 83, 30, 46, 1.25, 0x317b71);
		for (const z of [-19, 19]) for (const dx of [-12, 12]) post(x + dx, z, 84.1, 1.1, 1, bracket);
		post(x, 1, 84.25, 13.8, 1.25, dark);
		ring(x, 1, 85.5, 13.6, 1.45, 0xe0d3ab);
		for (let j = 0; j < 5; j++) {
			const a = ((j + Math.sign(x) * spin / 8) * Math.PI * 2) / 5;
			const blade = block(x + 6.5 * Math.cos(a), 1 + 6.5 * Math.sin(a), 85.4, 11.4, 4.4, 0.75, 0x9cc8b9);
			blade.rotation.y = 0.35 - a;
		}
		post(x, 1, 85.8, 3.8, 1.3, 0xc87542);
		for (const j of [-1, 1]) block(x + j * 5, 1, 86.3, 1.2, 26, 1.5, iron);
		for (const z of [-6, 6]) block(x, 1 + z, 86.5, 24, 1.1, 1.25, iron);
	}
	block(0, 38, 67, 80, 5, 11, sill);
	block(0, 41, 68, 75, 1, 7, recessed);
	box(0, 42, 72, 64, 1, 1.5, lamp(0x9bc7ba));
	for (const x of [-37, 37]) shaft(x, 42, 69, 1.25, 1.8, bracket);
	// A pair of returns sit on the far side of the fan pack.
	for (const x of [-20, 20]) {
		tube(
			[
				[x, -21, 83],
				[x, -21, 91],
				[x * 0.68, -21, 95],
				[x * 0.35, -21, 95],
				[x * 0.3, -21, 84],
			],
			2.1,
			0xb87445,
		);
		for (const u of [x, x * 0.3]) post(u, -21, 83.5, 3.2, 4, sill);
	}
}
// Three memory plates share the shelf uprights. Keep the forward
// edge clear of the travelling rail and the beacon on its right foot.
function memory(m) {
	const { block, post, shaft } = m;
	block(0, -1, 67, 80, 76, 3, iron);
	for (let i = 0; i < 3; i++) {
		const h = 70 + i * 8;
		const w = 82 - i * 2;
		block(0, -1, h, w - 7, w - 9, 2, dark);
		block(0, -1, h + 2, w, w - 4, 4.5, 0x843a3b);
		block(0, -1, h + 6.5, w, w - 4, 1.5, i === 2 ? 0xc75549 : 0xb74840);
		block(0, w / 2 - 2.7, h + 3.4, 32, 1.2, 1.8, nickel);
		for (const x of [-33, 33]) shaft(x, w / 2 - 2.8, h + 4, 1.2, 1.7, pewter);
		for (let j = -4; j <= 4; j++) block(w / 2 + 0.3, j * 4, h + 3, 1, 2, 2.8, iron);
	}
	for (const x of [-32, 32]) for (const z of [-31, 29]) post(x, z, 94, 1.8, 1.2, nickel);
	redisKeys(m, 94, 0);
}
function casework(m, redis, spin = 0) {
	const { block, post, box, shaft, ring, tube } = m;
	block(0, 0, 0, 81, 80, 4, iron);
	block(0, 0, 4, 80, 79, 3, pewter);
	block(0, -12, 7, 77, 52, 62, recessed);
	block(0, 14, 7, 74, 2, 60, dark);
	for (const x of [-36, 36]) {
		block(x, 0, 7, 5, 78, 62, wall);
		block(x, 41, 7, 5, 4, 61, sill);
		block(x, 43, 8, 2, 1, 60, lip);
		for (const h of [7, 61]) block(x, 40, h, 7, 8, 6, pewter);
	}
	// The upper apertures remain visible behind the order picker.
	for (const [x, z, h] of slots) {
		block(x, 15, h, 31, 2, 23, 0x101b25);
		block(x, 16, h, 28, 1, 20, iron);
		for (let i = -2; i <= 2; i++) block(x, 17, h + 10 + i * 3, 21, 1, 1.5, dark);
		block(x, z, h - 5, 32, 28, 4, sill);
		block(x, z, h - 1, 30, 26, 1, pewter);
		for (const j of [-1, 1]) {
			block(x + j * 13, z, h, 2, 25, 3, iron);
			post(x + j * 14, z - 10, h, 1.5, 22, nickel);
		}
		block(x, z + 14, h - 5, 32, 2, 4, wall);
		block(x, z + 15, h - 2, 32, 1, 1, lip);
		box(x, 20, h + 21, 24, 3, 1, lamp(0xd6d5bc));
	}
	// The receiving shoe and its separate waiting lip sit inside the sill.
	const [x, z, h] = table;
	// A recessed socket under the picker. Keep the rollers on the two
	// rails so the carrier can pass between them without crossing steel.
	block(x, z, h - 6, 31, 29, 0.8, 0x101721);
	for (const sign of [-1, 1]) {
		block(x + 14.5 * sign, z, h - 1.6, 2.5, 29, 2.5, lip);
		block(x, z + 14 * sign, h - 1.6, 26, 1.8, 2.6, pewter);
		shaft(x + 14.5 * sign, z, h + 1, 1.4, 22, nickel);
		for (const d of [-12, 12]) block(x + 14.5 * sign, z + d, h, 3, 2, 3, iron);
	}
	block(x, z + 14, h - 6, 31, 2, 6, enamel);
	block(x, z + 15, h - 5, 24, 1, 3, recessed);
	for (let j = -2; j <= 2; j++) block(x + 4 * j, z + 16, h - 5, 2, 1, 3, nickel);
	for (const u of [-26, 5]) {
		block(u, 18, h, 4, 6, 26, sill);
		post(u, 21, h, 1.6, 26, nickel);
	}
	block(20, 31, 6, 24, 18, 29, wall);
	block(20, 41, 9, 20, 2, 22, sill);
	for (let j = -2; j <= 2; j++) {
		block(20 + j * 3.3, 42, 12, 2, 1, 15, dark);
		block(20 + j * 3.3, 43, 12, 0.8, 1, 14, pewter);
	}
	const [a, b] = inlet;
	block(a, b, 0, 20, 20, 5, sill);
	for (const j of [-1, 1]) block(a + j * 10, b, 4, 2, 20, 5, pewter);
	for (let j = -2; j <= 2; j++) shaft(a + j * 4, b, 6, 2, 18, j % 2 ? nickel : iron);
	block(a, b + 10, 1, 21, 2, 5, iron);
	block(a, b + 11, 5, 20, 1, 1, enamel);
	// Separate transmission valve on the +X cheek. The top shutter lifts
	// on a miss to expose the pneumatic return to the origin.
	block(38, 0, 7, 2, 76, 61, sill);
	for (const z of [-19, 17]) {
		block(39.5, z, 40, 2, 35, 26, wall);
		block(41, z, 41, 1.4, 33, 24, enamel);
		for (const y of [44, 62]) for (const d of [-12, 12]) shaft(42, z + d, y, 1.1, 1.5, nickel, true);
	}
	for (let j = 0; j < 4; j++) {
		block(42, -19, 45 + j * 4, 1.5, 18, 2, dark);
		block(42, -19, 47 + j * 4, 2, 18, 1.2, lip);
	}
	for (const z of [8, 17, 26]) {
		tube(
			[
				[39, z, 78],
				[44, z, 77],
				[46, z, 70],
				[46, z, 51],
				[44, z, 46],
				[40, z, 46],
			],
			2,
			pewter,
		);
		for (const y of [50, 68]) post(46, z, y, 2.8, 3.5, bracket);
	}
	block(40, -9, 22, 3, 45, 15, dark);
	for (let j = 0; j < 5; j++) block(41, 5 + j * 6, 9, 2, 3, 11, iron);
	block(41, 18, 20, 2, 32, 2, enamel);
	shaft(39, -22, 14, 10, 2, iron, true);
	ring(40, -22, 14, 8, 1.5, nickel, 'x');
	if (redis) memory(m);
	else condenser(m, spin);
}

function liftBed(m) {
	const [x, z, h] = table;
	m.block(x, z, h - 4, 26, 25, 2.2, iron);
	rollers(m, x - 2 * rollerPitch, z, h, 5, 22);
	for (const side of [-1, 1]) {
		m.block(x, z + side * 11.9, h - 3.5, 26, 2.8, 3.1, sill);
		m.block(x, z + side * 11.9, h - 0.4, 25, 2.2, 0.9, nickel);
		for (const at of [-9.4, 9.4]) m.shaft(x + at, z + side * 13.2, h - 1.9, 1.1, 1.5, pewter);
	}
}
function pickup(slot, t) {
	// A normally retracted vacuum cup. Lead the duplicate out past the
	// front lip, then lower it into the stationary request tray.
	const [source, depth, h] = slots[slot];
	const sweep = ease((t - 0.19) / 0.5);
	const u = ease((t - 0.24) / 0.45);
	const v = ease((t - 0.1) / 0.25) - ease((t - 0.61) / 0.19);
	const x = source + (table[0] - source) * sweep;
	const z = depth + (table[1] - depth) * sweep + v * 25;
	const y = h + (table[2] + 7 - h) * u + v * 2;
	const lower = ease(t / 0.1);
	const reset = ease((t - 0.77) / 0.23);
	const record = [x, z, y];
	const arm = [
		x * lower * (1 - reset),
		34 + (z - 34) * lower * (1 - reset),
		67 + (y + 13 - 67) * lower * (1 - reset),
	];
	return { record, arm };
}
function rail({ block, box, shaft }, state, active) {
	const [x, z] = state.arm;
	shaft(0, 44, 69, 2.2, 74, steel, true);
	for (const sign of [-1, 1]) {
		block(sign * 34, 43, 64, 6, 9, 10, sill);
		shaft(sign * 34, 48, 69, 1.8, 2, nickel);
	}
	block(x, 43, 65, 16, 10, 9, iron);
	block(x, 48, 66, 14, 4, 8, bracket);
	for (const side of [-1, 1]) shaft(x + side * 5, 50, 70, 1.15, 2, iron);
	box(x, 50, 68, 5, 1, 2, lamp(active ? 0x86eed4 : 0x7d8a82));
	block(x, (44 + z) / 2, 69, 6, Math.abs(44 - z) + 5, 2, pewter);
}
function claw({ post, block }, state, active) {
	const [x, z, h] = state.arm;
	// Three nested cylinders hang from the rail. Each stage remains in
	// its bushing as the pickup shoe clears the shelf and lowers a copy.
	const travel = 70 - h;
	post(x, z, h, 2.1, travel, nickel);
	post(x, z, h + travel * 0.33, 3, travel * 0.67, sill);
	post(x, z, h + travel * 0.63, 4, travel * 0.37, iron);
	if (travel > 8) {
		post(x, z, h + travel * 0.33, 3.4, 2, bracket);
		post(x, z, h + travel * 0.63, 4.5, 2, steel);
	}
	post(x, z, h, 6.6, 1.6, dark);
	post(x, z, h + 1.5, 5.5, 2, active ? lip : bracket);
	if (travel > 6) block(x, z, h + 3.5, 8, 8, 2, iron);
}
function bypass(m, step) {
	const { block, box, post, shaft } = m;
	const lift = step * 2.8;
	// The shutter rolls back along the +X cheek, beyond the copy jaws.
	block(42, 7, 22, 4, 46, 16, dark);
	for (let i = 0; i < 3; i++) {
		const z = 19 - i * 12;
		for (const s of [-1, 1]) {
			const wedge = box(45, z, 28 + 2.5 * s, 1.6, 8, 3, step > i ? lamp(0x9ad9d5) : iron);
			wedge.rotation.x = -s * 0.75;
		}
	}
	// Roll the slats into a fixed head instead of passing through the cover.
	for (let j = 0; j < 5; j++) if (j + step < 5) block(47, 7, 23 + j * 3 + lift, 2, 44, 2.8, enamel);
	block(47, 7, 21 + lift, 2, 46, 2, lip);
	block(46, 7, 37, 3, 47, 3, sill);
	for (const z of [-17, 31]) {
		post(47, z, 19, 1.5, 21, nickel);
		shaft(48, z, 22 + lift, 2.3, 3, sill, true);
	}
}
function chamber({ block, box }, phase, purge) {
	const [x, z, h] = output;
	block(x, z, 1, 20, 27, 8, sill);
	block(x, z, 9, 22, 26, 2, nickel);
	block(x, z, 11, 20, 25, 2, dark);
	for (const j of [-1, 1]) {
		const p = z + j * (11 - phase * 1.8);
		block(x, p, h, 22, 4, 5, purge ? 0x995048 : pewter);
		block(x, p, h + 5, 22, 4, 1, nickel);
	}
	for (let j = 0; j < 5; j++)
		box(x + 10, z - 8 + j * 4, 3, 1, 2.4, 4, j <= phase ? lamp(purge ? 0xff935e : 0x6af3cb) : iron);
}
// A detented brass pointer runs on the two shelf lips. Empty brass
// sockets stay dark until a full cabinet has an eviction candidate.
function escapement({ block, box, shaft }, step) {
	if (step === 0) {
		block(0, 44, 32, 66, 3, 8, iron);
		shaft(0, 46, 35, 1.4, 62, nickel, true);
		for (const [x] of slots) {
			block(x, 47, 32, 17, 3, 7, recessed);
			for (const s of [-1, 1]) box(x + 7 * s, 49, 34, 1.5, 1, 3, steel);
		}
		return;
	}
	const x = slots[0][0] + (slots[1][0] - slots[0][0]) * ease((step - 1) / 8);
	block(x, 48, 30, 14, 5, 9, 0x965025);
	block(x, 51, 31, 12, 1.5, 7.5, 0x322633);
	// Solid arrowhead, tall enough to read even at a one-pixel pitch.
	for (let i = 0; i < 4; i++)
		box(x, 52, 32 + 2 * i, 11 - i * 2.7, 1.6, 2, lamp(i < 2 ? 0xffb638 : 0xffef99));
}

function bellLamp({ post, box }, alarm) {
	post(30, 39, 76, 4, 3, sill);
	post(30, 39, 79, 3.2, 5, alarm ? 0xe55744 : 0x487575);
	box(30, 39, 84, 5, 5, 1, alarm ? lamp(0xffe4a0) : nickel);
}
// Both sides of a miss use the same telescoping shoe. The arm folds
// around a low bearing on the front corner instead of crossing the wall.
function transfer(index) {
	const local = index < 21;
	const { from, to } = local ? { from: pickup(0, 1).record, to: output } : vaultTransfer;
	const t = (index % 21) / 20,
		curve = Math.sin(t * Math.PI);
	const [x, z, h] = from.map((v, i) => v + (to[i] - v) * t + (i === 2 ? 5 : 38) * curve);
	const data = releaseFrame(
		({ block, post, strut }) => {
			const tint = local ? sill : 0x345e89;
			const start = [40, 40, 0];
			const end = [x, z, h - 13];
			strut(start, end, 2.7, nickel);
			strut(
				start,
				end.map((v, i) => start[i] + 0.55 * (v - start[i])),
				4,
				tint,
			);
			post(40, 40, -4, 5.7, 9, iron);
			post(40, 40, 5, 5, 1.5, pewter);
			post(40, 40, 6.5, 2, 1.5, lip);
			post(x, z, h - 16, 6, 6, iron);
			block(x, z, h - 11, 26, 26, 2, tint);
			block(x, z, h - 9, 27, 27, 1.5, nickel);
			for (const side of [-1, 1]) block(x + side * 12, z, h - 7.5, 2, 26, 1.6, lip);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
	return { data, record: project([x, z, h]) };
}
export function bakeEdge(part, index) {
	if (part === 'shoe') return transfer(index);
	const state = pickup(index > 12 ? 1 : 0, (index % 13) / 12);
	const data = releaseFrame(
		(m) => {
			if (part === 'case') casework(m, index === 1);
			if (part === 'fans') casework(m, false, index + 1);
			if (part === 'pointer') escapement(m, index);
			if (part === 'rail') rail(m, state, index % 13 > 0);
			if (part === 'claw') claw(m, state, index % 13 > 0);
			if (part === 'gate') bypass(m, index);
			if (part === 'copy') chamber(m, index % 5, index >= 5);
			if (part === 'alarm') bellLamp(m, index);
			if (part === 'lift') liftBed(m);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
	return {
		data,
		record: project(state.record),
		table: project(table),
		inlet: project(inlet),
		output: project(output),
		slots: slots.map(project),
	};
}
