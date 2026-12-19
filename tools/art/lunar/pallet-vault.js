// Orthographic stacker crane. Its carriage, fork and the two shelf mouths
// are all dimensioned in the same space as the request pallet.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { pedestal, projectPoint, rise } from './infrastructure.js';
import { postgresHead, postgresTrunk } from './guestbook.js';
import { dark, iron, pewter, nickel, lamp, ease, panel } from './mechanics.js';
// Blue phosphate housings, blackened steel and rubbed aluminium guides.
const blue = 0x476985,
	cobalt = 0x354f67,
	navy = 0x243445,
	rim = 0x708799,
	casting = 0x706e67,
	shoe = 0xa39f94,
	highlight = 0xd5d1bc,
	recess = 0x13181d;
const pockets = [
	// The high seal needs clearance below the crossmember at the game camera.
	[17, 31, 52],
	[17, 31, 25],
];
const inlet = [-39, 45, 8],
	copy = [42, -24, 13];
const receiving = [-18, 31, 8];
const throat = 13;
const project = ([x, z, h]) => projectPoint(x, z, h);
const width = 160,
	depth = 176,
	ox = 80,
	oy = 122,
	scale = 6;

// Bent sheet cover and its two chamfered structural hoops. The flat top
// is the equipment room, with a recessed bank of ventilator slots.
function cover(w, h, bevel) {
	const shape = new T.Shape();
	shape.moveTo(-w, 0);
	for (const [x, y] of [
		[-w, h - bevel],
		[-w + bevel, h],
		[w - bevel, h],
		[w, h - bevel],
		[w, 0],
	])
		shape.lineTo(x, y);
	shape.closePath();
	return shape;
}
function roof({ block, profile, post }) {
	profile(cover(40, 15, 9), 0, -39, 88, 79, blue);
	for (const z of [-35, 30]) {
		profile(cover(41, 16, 9), 0, z, 88, 5, casting);
		profile(cover(41.3, 16.4, 9), 0, z + 4, 88, 1, shoe);
		for (const x of [-23, 23]) post(x, z + 2, 104, 1.35, 1, highlight);
	}
	block(0, -1, 103, 54, 54, 0.8, navy);
	block(0, -1, 103.8, 52, 52, 0.9, blue);
	for (const x of [-12, 12]) {
		for (let j = -3; j <= 3; j++) {
			block(x, j * 6, 104.7, 14, 2.6, 0.4, recess);
			block(x, j * 6 - 1.4, 105, 14, 1.2, 0.75, rim);
		}
		for (const z of [-24, 22]) post(x * 1.8, z, 104.7, 1.2, 1, shoe);
	}
}
function lintel({ block, shaft }) {
	block(0, 40, 88, 81, 5, 7, casting);
	block(0, 43, 89, 80, 1, 5, shoe);
	block(0, 43, 88, 71, 1, 1, recess);
	for (const x of [-36, -16, 16, 36]) shaft(x, 44, 91, 1.1, 1.1, iron);
}
// The narrow face carries the pressure gauge, oil return and service covers.
// The return pipes terminate at the sill, independent of the moving hoist.
function service({ profile, block, shaft, tube, post, strut, ring, box }) {
	block(37, 0, 6, 4, 77, 82, cobalt);
	for (const [z, w, y, h] of [
		[-20, 33, 60, 26],
		[12, 29, 60, 26],
		[-20, 33, 26, 37],
		[12, 29, 26, 37],
	]) {
		block(39, z, y, 1.3, w, h, navy);
		block(40, z, y + 0.8, 1, w - 1, h - 1.6, blue);
		for (const d of [-1, 1])
			for (const dh of [3, h - 3]) shaft(41, z + d * (w / 2 - 3), y + dh, 1.15, 1.2, shoe, true);
	}
	// Intake slats all have an open lower edge.
	for (let j = 0; j < 6; j++) {
		block(40.8, -20, 31 + j * 4, 1.2, 20, 2.3, recess);
		block(41.5, -20, 33 + j * 4, 1.6, 21, 1, rim);
	}
	const z = 12;
	profile(panel(0, 0, 19, 16, 2), 41.5, z, 73, 1.5, iron, true);
	profile(panel(0, 0, 15, 11, 1), 43, z, 73, 0.6, 0xc8c9b2, true);
	strut([44, z, 69], [44, z - 4, 76], 0.9, navy);
	shaft(44, z, 69, 1.4, 1.2, navy, true);
	for (const [index, y] of [51, 43].entries()) {
		for (const dz of [-5, 5]) {
			shaft(41.5, z + dz, y, 3, 2.5, iron, true);
			shaft(43, z + dz, y, 2, 1.4, index === 0 ? nickel : casting, true);
		}
	}
	for (const [dz, end] of [
		[27, 79],
		[33, 57],
	]) {
		tube(
			[
				[39, dz, end],
				[45, dz, end - 1],
				[46, dz, end - 7],
				[46, dz, 14],
				[44, dz, 8],
				[39, dz, 7],
			],
			1.8,
			0x69767b,
		);
		for (const base of [20, end - 10]) post(46, dz, base, 2.6, 3, shoe);
	}
	for (const h of [13, 37, 54]) block(45, 30, h, 6, 12, 3, casting);
	// Inspection opening and two steel anchor feet.
	block(39, 1, 6, 3, 28, 16, iron);
	for (let j = -1; j <= 1; j++) block(41, 2, 13 + j * 4, 1, 18, 1.8, recess);
	for (const z of [-34, 34]) {
		block(40, z, 0, 13, 9, 3, casting);
		const gusset = block(42, z, 2, 4, 7, 12, shoe);
		gusset.rotation.z = 0.32;
	}
	shaft(39, -24, 14, 10, 2, iron, true);
	ring(40, -24, 14, 8, 1.5, nickel, 'x');
}
function housing(m, cover = roof) {
	const { block, post, box, shaft } = m;
	block(0, 0, 0, 81, 80, 4, iron);
	block(0, 0, 4, 80, 78, 3, casting);
	block(0, -13, 7, 76, 50, 82, navy);
	block(0, 12, 8, 74, 3, 80, recess);
	for (const x of [-36, 36]) block(x, 2, 4, 7, 76, 84, cobalt);
	// Mirrored guides carry the moving shoe. The central dark channel
	// remains open all the way from the intake to the upper pocket.
	for (const x of [-31, -5]) {
		block(x, 15, 6, 7, 4, 80, iron);
		post(x, 18, 6, 2.4, 81, nickel);
		for (const h of [8, 80]) post(x, 18, h, 3.7, 5, shoe);
	}
	block(-18, 15, 9, 11, 3, 75, iron);
	for (let j = 0; j < 12; j++) block(-18, 17, 12 + j * 6, 9, 1, 1.7, pewter);
	for (const [x, z, h] of pockets) {
		block(x, 14, h, 30, 3, 25, recess);
		for (const j of [-1, 1]) block(x + j * 11, 16, h, 2, 4, 23, iron);
		block(x, z - 3, h - 5, 33, 28, 4, iron);
		block(x, z, h - 1, 27, 20, 1, pewter);
		for (const j of [-1, 1]) block(x + j * 13, z, h, 1.5, 22, 3, casting);
		block(x, 15, h + 22, 29, 6, 3, cobalt);
		box(x, 31, h + 24, 21, 2, 1.5, lamp(0xc3d6c7));
		block(x, 31, h + 25.5, 25, 4, 2, iron);
	}
	service(m);
	cover(m);
	lintel(m);
	const [x, z] = inlet;
	block(x, z, 0, 20, 20, 5, iron);
	for (const j of [-1, 1]) block(x + j * 10, z, 4, 2, 20, 5, pewter);
	for (let j = -2; j <= 2; j++) shaft(x + j * 4, z, 6, 2, 18, j % 2 ? nickel : iron);
	block(x, z + 10, 1, 21, 2, 5, iron);
	block(x, z + 11, 5, 20, 1, 1, casting);
	// The open pallet elevator seats over a blackened receiver. Keep the
	// sill fixed on the deck when the carriage climbs to either pocket.
	const [u, v, h] = receiving;
	block(u, v, h - 1, 28, 28, 0.5, recess);
	for (const sign of [-1, 1]) {
		block(u + sign * (throat + 1), v, 3, 2, 28, 4.5, casting);
		block(u, v + sign * (throat + 1), 4, 26, 2, 3.5, iron);
	}
}
function pose(n, slot) {
	const t = n / 36,
		h = pockets[slot][2];
	const up = ease(t / 0.31) - ease((t - 0.72) / 0.28);
	const deck = 8 + up * (h - 15);
	const reach = ease((t - 0.31) / 0.26);
	const extend = reach - ease((t - 0.62) / 0.1);
	const pick = 2.8 * (ease((t - 0.23) / 0.08) - ease((t - 0.57) / 0.05));
	const table = [receiving[0], receiving[1], deck];
	const record = [-18 + 35 * reach, 31, reach === 1 ? h + pick : deck + 7 + pick];
	return { record, table, extend, pick, up };
}
export const vaultTransfer = { from: pose(0, 0).record, to: copy };

// Three shutters in the left jamb show pressure behind the wall. A
// partial stroke exposes the leading brass edge before the amber glass.
// The signal and the fork have different jobs and independent pivots.
export const queueRegisterMount = [-41, 7, 40];
export function queueRegister({ block, box, shaft }, step) {
	const [x] = queueRegisterMount;
	block(x, 40, 7, 15, 10, 31, iron);
	block(x, 45.5, 8, 14, 2, 29, cobalt);
	block(x, 47, 10, 12, 1.5, 24, recess);
	for (const h of [7, 36]) {
		block(x, 42, h, 16, 12, 2, rim);
		for (const d of [-5, 5]) shaft(x + d, 48.4, h + 1, 1, 1, nickel);
	}
	for (let row = 0; row < 3; row++) {
		const base = 11 + 8 * row;
		const open = Math.min(3, Math.max(0, step - 3 * row));
		box(x, 48, base, 10, 1, 6, open ? lamp(0xffab35) : dark);
		if (open < 3) {
			block(x, 49, base + 2 * open, 10, 0.8, 6 - 2 * open, blue);
			block(x, 49.7, base + 2 * open, 10, 0.8, 1.2, open ? highlight : shoe);
		} else box(x, 49, base + 4, 10, 0.8, 2, lamp(0xffedb1));
	}
}

export function registerFrame(step, reverse = false) {
	return releaseFrame((m, first, _move, scene) => {
		const start = first();
		queueRegister(m, step);
		if (reverse) for (let j = start; j < first(); j++) scene.children[j].renderOrder = first() - j;
	}, width, depth, ox, oy, scale).data;
}

function carriage(m, { table, extend, pick, up }) {
	const { block, shaft, post, box } = m;
	const [x, z, h] = table;
	for (const j of [-1, 1]) {
		post(x + j * 13, 18, h - 4, 3.1, 9, casting);
		block(x + j * 12, 26, h - 5, 4, 23, 5, pewter);
		block(x + j * 12, 26, h, 4, 23, 1, casting);
	}
	// A ring instead of a solid table. The pallet passes up through the
	// center before the fork closes underneath its load.
	for (const s of [-1, 1]) {
		block(x + s * (throat + 1), z, h - 6, 2, 26, 5, navy);
		block(x + s * (throat + 1), z, h - 1, 2, 26, 1, pewter);
	}
	block(x, z + 13, h - 6, 31, 3, 6, casting);
	shaft(x, z + 15, h - 3, 2.5, 23, shoe, true);
	for (const s of [-1, 1]) {
		block(x + s * 13, z + 15, h - 7, 5, 7, 8, shoe);
		shaft(x + s * 13, z + 19, h - 3, 1.3, 2, iron);
	}
	block(x, z + 14, h - 4, 25, 1, 3, dark);
	for (const j of [-1, 1]) shaft(x + j * 7, z + 15, h - 3, 2.7, 1.6, up > 0.1 ? 0x9a4e42 : iron, true);
	block(x, 20, h, 25, 3, 7, iron);
	for (const j of [-1, 1]) {
		const rail = z + j * (7 + (1 - ease(up * 4)) * 6);
		block(x + 17.5 * extend, rail, h + 3 + pick, 19 + 35 * extend, 3.2, 2.5, shoe);
		block(x + 35 * extend, rail, h + 5 + pick, 17, 3.2, 1.2, nickel);
	}
	// A single cable winds onto the drum behind the exposed bearing.
	post(-32, 42, h - 2, 1.15, 95 - h, nickel);
	block(-32, 42, h - 4, 5, 5, 6, casting);
	block(-29, 41, 89, 18, 7, 10, iron);
	shaft(-29, 43, 94, 6.7, 6, casting);
	shaft(-29, 47, 94, 5.3, 3, nickel);
	shaft(-29, 49, 94, 3.6, 2, iron);
	shaft(-29 + 2 * Math.cos(up * 4), 50, 94 + 2 * Math.sin(up * 4), 1.25, 1.5, highlight);
}
function face(m, hot) {
	const { block, box, profile, shaft } = m;
	for (const x of [-37, 37]) {
		block(x, 40, 7, 5, 4, 71, navy);
		block(x, 42, 8, 3, 2, 70, blue);
		block(x - 1.5, 43, 8, 1, 1, 70, rim);
		for (const h of [6, 76]) block(x, 40, h, 8, 8, 7, casting);
		for (const h of [9, 28, 69, 80]) shaft(x, 44, h, 1.3, 2, shoe);
	}
	for (const [x, z, h] of pockets) {
		block(x, z + 11, h - 4, 33, 3, 5, cobalt);
		block(x, z + 12, h + 1, 32, 1, 1.7, nickel);
		for (const s of [-1, 1]) block(x + s * 13, z + 12, h - 4, 3, 2, 5, casting);
	}
	block(18, 39, 5, 34, 4, 14, cobalt);
	block(18, 42, 7, 28, 2, 9, navy);
	for (let j = -3; j <= 3; j++) block(18 + j * 3.5, 43, 7, 1.5, 1, 9, pewter);
	profile(panel(0, 0, 13, 20, 3), -37, 42, 49, 3, iron);
	for (const h of [43, 51]) box(-37, 45, h, 6, 1, 4, lamp(hot ? 0xff4a2c : 0x92c3b5));
	shaft(35, 44, 86, 2, 1, nickel);
}
function module(m, index, travel = 0) {
	const { block, box, shaft } = m;
	if (index === 0) {
		// A follower has paired horizontal actuators instead of the single gauge.
		for (const h of [29, 69]) {
			block(42, -6, h - 3, 5, 57, 11, iron);
			block(45, -6, h - 1, 3, 53, 7, 0x2e716e);
			shaft(47, -6, h + 2, 2.5, 40, nickel);
			for (const z of [-31, 19]) {
				block(46, z, h - 4, 8, 7, 12, casting);
				shaft(50, z, h + 2, 2.5, 2, shoe, true);
			}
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
	// Only the sprung shoe follows the load. The steel surround and
	// the row of lamps stay fixed when the slide hits its stop.
	const seat = h + travel * pedestal / rise;
	for (const j of [-1, 1]) {
		const p = z + j * (11 - phase * 1.8);
		if (travel > 0) block(x, p, h - 0.1, 19, 3, seat - h + 0.2, iron);
		block(x, p, seat, 22, 4, 5, purge ? 0x9b5143 : 0x438580);
		block(x, p, seat + 5, 22, 4, 1, nickel);
	}
	for (let j = 0; j < 5; j++)
		box(x + 10, z - 8 + j * 4, 3, 1, 2.4, 4, j <= phase ? lamp(purge ? 0xff935e : 0x6af3cb) : iron);
}
export function vault(index, frame) {
	const state = pose(frame, index);
	const [x, z, h] = state.table;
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
		// Both the hoist and the incoming pallet share this deck opening.
		mouth: [[-throat, throat], [throat, throat], [throat, -throat]].map(([u, v]) => projectPoint(x + u, z + v, h)),
		record: project(state.record),
		pockets: pockets.map(project),
		inlet: project(inlet),
		copy: project(copy),
	};
}
export function attachment(index, travel = 0, reverse = false) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			if (index === 13) lintel(m);
			else module(m, index, travel);
			if (travel)
				for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
		},
		width,
		depth,
		ox,
		oy,
		scale,
	).data;
}

// On deep racks the second pocket is the mouth of the magazine. The
// paired slats rise inside the pocket, below the upper shelf's steel lip.
export function shutterFrame(open, reverse = false) {
	return releaseFrame(
		({ block }, first, move, scene) => {
			const from = first();
			const [x, z, h] = pockets[1];
			const height = 28 - open * 4;
			block(x, z + 10.6, h, 33.6, 1.2, height, cobalt);
			block(x + 16.1, z - 0.4, h, 1.3, 20.6, height, navy);
			for (let n = 0; n < height; n += 4) {
				block(x, z + 11.6, h + n, 33.2, 0.7, 1.2, rim);
				block(x + 17.2, z, h + n, 0.8, 21.4, 1.2, blue);
			}
			block(x, z + 11.9, h + height - 1.6, 33, 1.2, 1.8, shoe);
			for (let i = from; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
		},
		width,
		depth,
		ox,
		oy,
		scale,
	).data;
}

// Set the reduction gear into the roof in place of the fan bank. The
// machined casting has the same clearance as the ventilated housing.
function bearing({ block, post, ring }) {
	block(0, 0, 88, 79, 78, 1.6, navy);
	block(0, 0, 89.6, 77, 76, 1.5, blue);
	for (const z of [-36, 35]) {
		block(0, z, 90.5, 74, 4, 1.8, casting);
		for (const x of [-30, -15, 15, 30]) post(x, z, 92.3, 1.1, 0.8, highlight);
	}
	for (const x of [-31, 32]) {
		for (let j = -4; j <= 4; j++) {
			block(x, j * 6, 91.1, 8, 2.5, 0.5, recess);
			block(x, j * 6 - 1.4, 91.6, 8, 1, 0.8, rim);
		}
	}
	post(5, 5, 91.1, 21.5, 1.5, navy);
	ring(5, 5, 92.5, 21, 0.7, nickel);
}

// A flexible hydraulic trunk drives the winch above the fork. Render both
// together so the travelling ear can pass behind the front bearing.
export function vaultDrive(phase, read, reverse = false) {
	return releaseFrame(
		(m, first, move, scene) => {
			housing(m, bearing);
			carriage(m, pose(0, 0));
			const start = first();
			postgresHead(m, 0, phase, read);
			for (let i = start; i < first(); i++) {
				const mesh = scene.children[i];
				mesh.scale.multiplyScalar(0.88);
				mesh.position.multiplyScalar(0.88);
				mesh.position.x += 5;
				mesh.position.y += 89;
				mesh.position.z += 5;
			}
			const bend = ease(phase / 6);
			postgresTrunk(
				m,
				new T.CatmullRomCurve3([
					new T.Vector3(5, 106.6, 24.4),
					new T.Vector3(6, 103, 32),
					new T.Vector3(5, 99 + 4 * bend, 41 + 3 * bend),
					new T.Vector3(-9, 96 + 5 * bend, 45 + 3 * bend),
					new T.Vector3(-20, 101, 43),
					new T.Vector3(-23, 98, 43),
				]),
			);
			m.post(-23, 43, 94, 5.3, 4, iron);
			m.drum(-23, 43, 98, 5.1, 1.4, phase ? lamp(read ? 0xa1e5ef : 0x8dd3b4) : nickel);
			for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
		},
		width,
		depth,
		ox,
		oy,
		scale,
	).data;
}

// A second spindle occupies the lower service hatch. The four-lane
// configuration fills all three hatches. One 26-unit casting pitch fits
// between the foot and lintel. Project each from the same machine origin.
const railZ = -6;
const levels = [4, 30, 56];
export function magazineMounts() {
	const base = projectPoint(44, railZ, levels[0]);
	return levels.map((h) => projectPoint(44, railZ, h)[1] - base[1]);
}

const mask = new T.MeshBasicMaterial({ colorWrite: false });
const light = new T.MeshBasicMaterial();
const readGlass = lamp(0x8ad9ff);
const writeGlass = lamp(0x94e7b6);

// A recessed glass window remains visible when the roller carriage is
// inside the vault. One wide bar tracks reads, a split pair tracks writes.
function driveWindow({ profile, block, shaft, box }, z, y, write) {
	const surround = panel(0, 0, 16, 17, 2);
	surround.holes.push(panel(0, 0, 12, 9, 1.2));
	profile(surround, 52, z + 17.2, y + 13, 2.4, blue);
	block(52, z + 17.1, y + 8, 13, 0.3, 10, recess);
	for (const x of [47, 57])
		for (const h of [6.6, 19.4]) shaft(x, z + 19.8, y + h, 1.1, 0.9, shoe);
	if (write === null) return;
	if (write) {
		for (const h of [10, 14]) box(52, z + 17.6, y + h, 9.6, 0.5, 2.3, writeGlass);
	} else box(52, z + 17.6, y + 11, 9.6, 0.5, 4, readGlass);
}

export function magazineFrame(write, step, reverse = false) {
	return magazine(write, step, reverse, false).data;
}
export function magazineOpening(step) {
	return magazine(false, step, false, true);
}

// The drawer is permanent hardware. A depth-only pass registers the clear
// space above its rollers for the same runtime box as the main hoist.
function magazine(write, step, reverse, opening) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			const { block, box, shaft } = m;
			const z = railZ,
				y = levels[0],
				busy = write !== null;
			const extend = busy ? step / 5 : 0;
			// Travel through the rear service port. Fully home, even the front
			// address plate is behind the wall, so a transfer is never exposed.
			const x = 33 + 33 * extend;
			// The pneumatic socket replaces the access cover on the right wall.
			block(42, z, y, 6, 35, 25.6, cobalt);
			block(45, z, y + 2, 1.2, 29, 21.6, recess);
			block(54, z, y, 23.2, 34, 3, iron);
			block(51.5, z, y + 23, 16, 34, 2.2, blue);
			block(59.9, z, y + 23, 1.2, 34, 2, rim);
			// Rolled cover, inspection slots and the far end of the return spring.
			for (const offset of [-8, -4, 0, 4, 8])
				block(51.5, z + offset, y + 25.2, 8, 1.8, 0.35, navy);
			driveWindow(m, z, y, write);
			for (const d of [-1, 1]) {
				block(52, z + d * 15, y + 3, 17, 3.9, 20, navy);
				block(61, z + d * 15, y + 3, 2.4, 3.9, 20, blue);
				block(54, z + d * 11, y + 3, 22, 2.4, 2.2, shoe);
				for (const h of [5, 20]) shaft(62, z + d * 15, y + h, 1.25, 1.2, nickel, true);
			}
			block(x, z, y + 3.2, 20, 19, 2.7, pewter);
			block(x + 10, z, y + 2.8, 1.8, 19.5, 4, iron);
			box(x + 11, z, y + 3.6, 0.8, 14, 2.1, busy ? (write ? writeGlass : readGlass) : casting);
			for (const d of [-8, -4, 0, 4, 8]) shaft(x + d, z, y + 6, 1, 18, iron);
			for (let i = start; i < first(); i++) {
				scene.children[i].renderOrder = reverse ? first() - i : i;
				if (opening) scene.children[i].material = mask;
			}
			if (opening) {
				// Clearance ends at the steel roof inside the press. Outside
				// its lip the register can also expose a raised revision tag.
				const left = Math.max(45.7, x - 10);
				const right = x + 10;
				const under = Math.min(60.5, right);
				if (left < under)
					box((left + under) / 2, z, y + 6.7, under - left, 20, 16.2, light).renderOrder = first();
				if (right > under)
					box((under + right) / 2, z, y + 6.7, right - under, 20, 23, light).renderOrder = first();
				return projectPoint(x, z, y + 7);
			}
		},
		width,
		depth,
		ox,
		oy,
		scale,
	);
}

// The query reader is bolted to the stock PostgreSQL casting. Include
// the parked hoist and front posts in the depth pass for its mechanisms.
export function tableHousing(m) {
	housing(m, bearing);
	carriage(m, pose(0, 0));
	face(m, false);
}
