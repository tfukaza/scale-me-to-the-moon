// A low cache house. The crown follows the lobes of the Cloudflare bell in
// network.js. Two local copies can be accessed directly under the bell.
import * as T from 'three';
import { vaultTransfer } from './pallet-vault.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, ivory, lamp, ease, panel } from './mechanics.js';
const orange = 0xeb8736,
	sun = 0xffb854,
	rust = 0x9b5034,
	oxide = 0x683831,
	red = 0xce6231;
const slots = [
	[-17, 29, 41],
	[16, 29, 41],
];
const inlet = [-39, 45, 8],
	output = [42, -22, 13],
	table = [-11, 35, 9];
const project = (p) => projectPoint(...p);
function cloud(r) {
	const s = new T.Shape();
	s.moveTo(-41 * r, 0);
	s.lineTo(-41 * r, 7 * r);
	s.bezierCurveTo(-41 * r, 16 * r, -35 * r, 23 * r, -26 * r, 23 * r);
	s.bezierCurveTo(-19 * r, 53 * r, 12 * r, 48 * r, 17 * r, 24 * r);
	s.bezierCurveTo(29 * r, 30 * r, 41 * r, 20 * r, 41 * r, 8 * r);
	s.lineTo(41 * r, 0);
	s.closePath();
	return s;
}
function bell({ profile, block, box, shaft, ring }) {
	// Full-width pressed orange enclosure with rolled seams and a cast front cap.
	profile(cloud(1), 0, -37, 69, 76, orange);
	for (const z of [-36, -12, 12, 36]) {
		profile(cloud(1.022), 0, z, 69, 2.4, red);
		profile(cloud(1.03), 0, z + 1.2, 69, 1, sun);
	}
	profile(cloud(1), 0, 39, 69, 2, oxide);
	profile(cloud(0.96), 0, 41, 70, 1.5, orange);
	const wing = new T.Shape();
	wing.moveTo(12, 0);
	wing.lineTo(19, 20);
	wing.bezierCurveTo(29, 24, 37, 16, 37, 7);
	wing.lineTo(37, 0);
	wing.closePath();
	profile(wing, 0, 42.7, 71, 1, sun);
	// Blower intake, shutoff and eyebrow above the retrieval rail.
	shaft(-7, 43, 90, 10.6, 2, rust);
	shaft(-7, 44, 90, 8, 2, dark);
	ring(-7, 45, 90, 9, 1.1, sun, 'z');
	for (let j = -2; j <= 2; j++) block(-7, 45, 89 + j * 3, 14 - Math.abs(j) * 2, 1.2, 1.7, pewter);
	for (const x of [-34, 31]) shaft(x, 44, 78, 1.4, 2, nickel);
	block(0, 43, 68, 80, 5, 6, oxide);
	box(0, 46, 70, 72, 1, 2, lamp(0xffe5a6));
}
function casework(m) {
	const { block, post, box, shaft, ring, profile } = m;
	block(0, 0, 0, 81, 80, 4, iron);
	block(0, 0, 4, 80, 79, 3, pewter);
	block(0, -12, 7, 77, 52, 62, oxide);
	block(0, 14, 7, 74, 2, 60, dark);
	for (const x of [-36, 36]) {
		block(x, 0, 7, 5, 78, 62, red);
		block(x, 41, 7, 5, 4, 61, rust);
		block(x, 43, 8, 2, 1, 60, sun);
		for (const h of [7, 61]) block(x, 40, h, 7, 8, 6, pewter);
	}
	// The upper apertures remain visible behind the order picker.
	for (const [x, z, h] of slots) {
		block(x, 15, h, 31, 2, 23, 0x101b25);
		block(x, 16, h, 28, 1, 20, iron);
		for (let i = -2; i <= 2; i++) block(x, 17, h + 10 + i * 3, 21, 1, 1.5, dark);
		block(x, z, h - 5, 32, 28, 4, rust);
		block(x, z, h - 1, 30, 26, 1, pewter);
		for (const j of [-1, 1]) {
			block(x + j * 13, z, h, 2, 25, 3, iron);
			post(x + j * 14, z - 10, h, 1.5, 22, nickel);
		}
		block(x, z + 14, h - 5, 32, 2, 4, red);
		block(x, z + 15, h - 2, 32, 1, 1, sun);
		box(x, 20, h + 21, 24, 3, 1, lamp(0xffe4bd));
	}
	// The receiving shoe and its separate waiting lip sit inside the sill.
	const [x, z, h] = table;
	block(x, z, h - 6, 31, 27, 5, rust);
	block(x, z, h - 1, 30, 26, 1, dark);
	for (let j = -3; j <= 3; j++) shaft(x + 4 * j, z, h - 1, 1.7, 24, j % 2 ? pewter : nickel);
	for (const sign of [-1, 1]) block(x + 14 * sign, z, h, 2, 27, 3, sun);
	block(x, z + 14, h - 6, 31, 2, 6, orange);
	block(x, z + 15, h - 5, 24, 1, 3, oxide);
	for (let j = -2; j <= 2; j++) block(x + 4 * j, z + 16, h - 5, 2, 1, 3, nickel);
	for (const u of [-26, 5]) {
		block(u, 18, h, 4, 6, 26, rust);
		post(u, 21, h, 1.6, 26, nickel);
	}
	block(20, 31, 6, 24, 18, 29, red);
	block(20, 41, 9, 20, 2, 22, rust);
	for (let j = -2; j <= 2; j++) {
		block(20 + j * 3.3, 42, 12, 2, 1, 15, dark);
		block(20 + j * 3.3, 43, 12, 0.8, 1, 14, pewter);
	}
	const [a, b] = inlet;
	block(a, b, 0, 20, 20, 5, rust);
	for (const j of [-1, 1]) block(a + j * 10, b, 4, 2, 20, 5, pewter);
	for (let j = -2; j <= 2; j++) shaft(a + j * 4, b, 6, 2, 18, j % 2 ? nickel : iron);
	block(a, b + 10, 1, 21, 2, 5, iron);
	block(a, b + 11, 5, 20, 1, 1, orange);
	// Separate transmission valve on the +X cheek. The top shutter lifts
	// on a miss to expose the pneumatic return to the origin.
	block(38, 0, 7, 2, 76, 61, rust);
	profile(panel(0, 0, 69, 45, 4), 39, 0, 45, 1.4, oxide, true);
	profile(panel(0, 0, 66, 41, 3), 40, 0, 45, 1.3, red, true);
	profile(cloud(0.56), 42, 0, 42, 1.8, ivory, true);
	block(40, -9, 22, 3, 45, 15, dark);
	for (let j = 0; j < 5; j++) block(41, 5 + j * 6, 9, 2, 3, 11, iron);
	block(41, 18, 20, 2, 32, 2, orange);
	shaft(39, -22, 14, 10, 2, iron, true);
	ring(40, -22, 14, 8, 1.5, nickel, 'x');
	bell(m);
}
function pickup(slot, t) {
	// A normally retracted vacuum cup. Lead the duplicate out past the
	// front lip, then lower it into the stationary request tray.
	const [source, depth, h] = slots[slot];
	const sweep = ease((t - 0.19) / 0.5);
	const u = ease((t - 0.24) / 0.45);
	const v = ease((t - 0.1) / 0.25) - ease((t - 0.61) / 0.19);
	const x = source + (table[0] - source) * sweep;
	const z = depth + (table[1] - depth) * sweep + v * 15;
	const y = h + (table[2] + 7 - h) * u + v * 3;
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
function rail(m, state, active) {
	const { block, box, shaft } = m;
	const [x, z, h] = state.arm;
	shaft(0, 45, 74, 1.8, 71, nickel, true);
	block(x, 41, 69, 13, 9, 5, iron);
	block(x, 45, 69, 11, 3, 6, orange);
	box(x, 47, 71, 8, 1, 2, lamp(active ? 0x8affcf : 0xffd66e));
	block(x, (45 + z) / 2, 69, 6, Math.abs(45 - z) + 4, 2, pewter);
}
function claw(m, state, active) {
	const { post, spring } = m;
	const [x, z, h] = state.arm;
	post(x, z, h, 2.4, 70 - h, nickel);
	if (h < 57) spring(x, z, h + 3, 3.6, 62 - h, 5, 0.8, 0xefa342);
	post(x, z, h, 7, 1.5, iron);
	post(x, z, h + 1.5, 5, 2, active ? 0x59dab4 : rust);
}
function bypass(m, step) {
	const { block, box, post, shaft } = m;
	const lift = step * 2.8;
	// The shutter rolls back along the +X cheek, beyond the copy jaws.
	block(42, 7, 22, 4, 46, 16, dark);
	for (let i = 0; i < 3; i++) {
		const z = 19 - i * 12;
		for (const s of [-1, 1]) {
			const wedge = box(45, z, 28 + 2.5 * s, 1.6, 8, 3, step > i ? lamp(0xffca65) : iron);
			wedge.rotation.x = -s * 0.75;
		}
	}
	// Roll the slats into a fixed head instead of passing through the cloud.
	for (let j = 0; j < 5; j++) if (j + step < 5) block(47, 7, 23 + j * 3 + lift, 2, 44, 2.8, orange);
	block(47, 7, 21 + lift, 2, 46, 2, sun);
	block(46, 7, 37, 3, 47, 3, rust);
	for (const z of [-17, 31]) {
		post(47, z, 19, 1.5, 21, nickel);
		shaft(48, z, 22 + lift, 2.3, 3, rust, true);
	}
}
function chamber({ block, box }, phase, purge) {
	const [x, z, h] = output;
	block(x, z, 1, 20, 27, 8, rust);
	block(x, z, 9, 22, 26, 2, nickel);
	block(x, z, 11, 20, 25, 2, dark);
	for (const j of [-1, 1]) {
		const p = z + j * (11 - phase * 1.8);
		block(x, p, h, 22, 4, 5, purge ? red : pewter);
		block(x, p, h + 5, 22, 4, 1, nickel);
	}
	for (let j = 0; j < 5; j++)
		box(x + 10, z - 8 + j * 4, 3, 1, 2.4, 4, j <= phase ? lamp(purge ? 0xff935e : 0x6af3cb) : iron);
}
function bellLamp({ post, box }, alarm) {
	post(30, 40, 80, 4, 3, rust);
	post(30, 40, 83, 3.6, 7, alarm ? 0xff4b2e : oxide);
	box(30, 40, 90, 4, 4, 1, alarm ? lamp(0xffe4a0) : nickel);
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
			const tint = local ? rust : 0x345e89;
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
			post(40, 40, 6.5, 2, 1.5, sun);
			post(x, z, h - 16, 6, 6, iron);
			block(x, z, h - 11, 26, 26, 2, tint);
			block(x, z, h - 9, 27, 27, 1.5, nickel);
			for (const side of [-1, 1]) block(x + side * 12, z, h - 7.5, 2, 26, 1.6, sun);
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
			if (part === 'case') casework(m);
			if (part === 'rail') rail(m, state, index % 13 > 0);
			if (part === 'claw') claw(m, state, index % 13 > 0);
			if (part === 'gate') bypass(m, index);
			if (part === 'copy') chamber(m, index % 5, index >= 5);
			if (part === 'alarm') bellLamp(m, index);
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
