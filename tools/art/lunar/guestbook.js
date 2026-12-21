import * as T from 'three';
import { iron, dark, nickel, pewter, ivory, mint, ice, tau, lamp, ease, panel } from './mechanics.js';
import { nodePitch } from './infrastructure.js';
import { finish } from './clockwork.js';

// Each server tier has six service bays. A rotary distributor carries one
// packet between ports, leaving the cartridge dock on the +X rim clear.
function nodeParts(m) {
	const { box } = m;
	const jade = 0x479561,
		pine = 0x235a44,
		edge = 0x9ae196,
		leaf = 0x62bf70;

	// Local coordinates on a tangent plane. Faces, rails and service ports
	// all use the same six normals so taller racks stack without offsets.
	function face(a, offset, r, y, w, d, height, c) {
		const u = Math.sin(a) * r + Math.cos(a) * offset;
		const v = Math.cos(a) * r - Math.sin(a) * offset;
		const piece = box(u, v, y, w, d, height, c.isMaterial ? c : finish(c));
		piece.rotation.y = a;
		return piece;
	}
	return { jade, pine, edge, leaf, face };
}

export function nodeRack(m, tier) {
	const { skid, post, hex, tube } = m;
	const { jade, pine, face } = nodeParts(m);
	const h = 12 + tier * nodePitch;
	skid(jade);
	for (let k = 0; k < tier; k++) {
		const y = 12 + k * nodePitch;
		hex(0, 0, y, 34, 2, iron);
		hex(0, 0, y + 2, 33, 10, pine);
		hex(0, 0, y + 12, 34, 1, pewter);
		for (let i = 0; i < 6; i++) {
			const a = (tau * (i + 0.5)) / 6;
			face(a, 0, 28.8, y + 2.1, 26, 1.8, 9.4, jade);
			// One recessed readout per face. Let the broad green planes and
			// uninterrupted hexagonal outline carry the Node.js identity.
			face(a, 0, 29.8, y + 5.65, 17, 0.35, 1.6, pine);
			face(a, ((k % 3) - 1) * 5, 30.15, y + 5.7, 3, 0.35, 1.55, greenSteel);
			for (const sign of [-1, 1]) face(a, sign * 11.6, 29.78, y + 6, 0.6, 0.42, 0.66, greenSteel);
			if (k === tier - 1) {
				for (let j = -2; j <= 2; j++) {
					face(a, j * 2.6, 29.8, y + 8.3, 1, 0.4, 2.35, pine);
				}
			}
		}
	}
	for (let i = 0; i < 6; i++) {
		const a = (tau * i) / 6,
			x = Math.sin(a) * 32,
			z = Math.cos(a) * 32;
		post(x, z, 12, 2.2, h - 12, greenSteel);
		post(x, z, h - 1.6, 2.35, 1.6, pine);
	}
	// One coolant riser follows the seam between the two front bays.
	tube(
		[
			[23, 17, 13],
			[25, 18, 14],
			[28, 18, 17],
			[29, 18, h - 4],
			[28, 16, h - 2],
		],
		0.85,
		pewter,
	);
	for (let i = 1; i < tier; i++) post(29, 18, 11 + i * nodePitch, 1.4, 1.8, greenSteel);
}

// Register a single 24-pose roof against the top of every rack. At the
// home stop the carriage straddles the well and its pallet moves vertically.
export function nodeLoop(m, phase, tier = 1, { idle = 0, shake = 0 } = {}) {
	const { post, ring, hex, part, crate } = m;
	const { jade, pine, edge, leaf, face } = nodeParts(m);
	const h = 12 + tier * nodePitch;
	const radius = 20.5,
		well = 8.55;
	const lift = ease(phase / 5) - ease((phase - 19) / 5);
	const turn = Math.max(0, Math.min(1, (phase - 5) / 14));
	const sweep = tau * (turn - (0.55 * Math.sin(tau * turn)) / tau);
	const deck = h - 9 + 21 * lift;

	// The aperture goes through every layer of the lid. The rack hides
	// the descending load as soon as it passes below the floor of the well.
	for (const [y, r, thickness, c] of [
		[0, 35, 2, pine],
		[2, 34, 2, leaf],
		[4, 33, 1, edge],
		[5, 31, 2, dark],
	]) {
		const top = new T.Shape();
		for (let i = 0; i < 6; i++) {
			const a = (i * tau) / 6;
			const x = r * Math.sin(a),
				z = -r * Math.cos(a);
			if (!i) top.moveTo(x, z);
			else top.lineTo(x, z);
		}
		top.closePath();
		const hole = new T.Path();
		hole.absarc(0, -radius, well, 0, tau, true);
		top.holes.push(hole);
		part(
			new T.ExtrudeGeometry(top, { depth: thickness, bevelEnabled: false, curveSegments: 48 }),
			0,
			0,
			h + y,
			finish(c),
		).rotation.x = -Math.PI / 2;
	}
	post(0, radius, h, well, 0.2, dark);
	ring(0, radius, h + 7, well, 0.55, nickel);
	// Terminate the rails at the lip. A plate underneath carries the
	// load to the fork and waits at the shaft for the carriage to return.
	for (const r of [16, 25]) {
		const gap = Math.acos((r * r + radius * radius - well * well) / (2 * r * radius));
		const rail = part(new T.TorusGeometry(r, 0.6, 10, 96, tau - 2 * gap), 0, 0, h + 7, finish(pewter));
		rail.rotation.x = -Math.PI / 2;
		rail.rotateZ(gap - Math.PI / 2);
	}
	for (let i = 0; i < 6; i++) {
		const a = (tau * (i + 0.5)) / 6;
		face(a, 0, 26, h + 7, 4.5, 1.2, 0.5, lift && i === Math.floor((sweep * 6) / tau) % 6 ? lamp(mint) : pine);
	}
	const piston = deck - 2 - 4 * (ease((phase - 5) / 2) - ease((phase - 17) / 2));
	if (piston > h + 0.2) post(0, radius, h + 0.2, 2.6, piston - h - 0.2, nickel);
	for (const s of [-1, 1]) {
		face(sweep, s * 7.7, 15, h + 8.5, 1.35, 14, 1.65, greenSteel);
		face(sweep, s * 7.7, 20, h + 10, 1.45, 5, 0.85, pewter);
	}
	face(sweep, 0, 9, h + 8.5, 16, 3, 1.65, greenSteel);
	const x = Math.sin(sweep) * radius,
		z = Math.cos(sweep) * radius;
	if (deck > h + 0.2) {
		post(x, z, Math.max(h + 0.2, deck - 2), 7.3, Math.min(2, deck - h - 0.2), iron);
		ring(x, z, deck - 0.35, 7.15, 0.35, nickel);
	}
	// Only the loaded pallet rides the loop. The empty shoe balances it.
	const back = sweep + Math.PI;
	face(back, 0, 14, h + 8, 4.4, 16, 1.9, greenSteel);
	face(back, 0, 14, h + 9.9, 1.3, 16, 0.45, nickel);
	hex(-x, -z, h + 8, 6, 2, iron);
	hex(-x, -z, h + 10, 5.6, 1, pewter);
	hex(-x, -z, h + 11, 4.7, 0.4, greenSteel);
	post(-x, -z, h + 11.4, 1.8, 0.55, nickel);
	crate(x, z, deck, 'waiting', 1.04, 0, h + 0.2, sweep);
	post(0, 0, h + 7, 9, 7, iron);
	ring(0, 0, h + 11, 9, 0.55, nickel);
	hex(0, 0, h + 14 + 3 * Math.abs(shake), 11, 4, pine, 9);
	// The indicator lifts to clear the loaded carriage, then seats again.
	const angle = Math.PI / 6;
	const center = h + 26 + 14 * lift + 4 * idle + 4 * shake;
	function badge(r, d, c) {
		const plate = part(new T.CylinderGeometry(r, r, d, 6), 0, 0, center, finish(c));
		plate.rotation.order = 'YXZ';
		plate.rotation.set(Math.PI / 2, angle, 0);
	}
	badge(13, 5, pine);
	badge(11.8, 5.8, edge);
	badge(10.4, 6.7, jade);
	for (const [u, v, w, l] of [
		[-2, -0.25, 1.6, 8],
		[-4, -4, 5, 1.6],
		[-6, -3, 1.5, 2.5],
		[4, 4, 5.7, 1.5],
		[2, 2, 1.5, 4],
		[4, 0, 5.5, 1.5],
		[6, -2, 1.5, 4],
		[4, -4, 5.7, 1.5],
	]) {
		face(angle, u, 3.5, center + v - l / 2, w, 1, l, ivory);
	}
	for (const s of [-1, 1]) {
		const x = s * 6,
			z = -x * Math.tan(angle);
		post(x, z, h + 14, 2.15, 6, greenSteel);
		post(x, z, h + 19, 2.25, 1, pewter);
		post(x, z, h + 20, 1.45, 2 + 14 * lift, nickel);
	}
}
const greenSteel = 0x3b6556;

const blue = 0x4193bf, pale = 0x93ddf1, marine = 0x265875;

export function sqliteQuill({ profile, tube }, z, y, tilt, gap = 0) {
	// Split vanes and a curved central spine cut from enamelled sheet.
	const feather = new T.Shape();
	feather.moveTo(0, 0);
	feather.bezierCurveTo(2, 18, 3, 28, 27, 35);
	feather.quadraticCurveTo(26, 29, 23, 24);
	feather.lineTo(18, 21);
	feather.lineTo(22, 22);
	feather.lineTo(18, 15);
	feather.lineTo(13, 13);
	feather.lineTo(16, 13);
	feather.quadraticCurveTo(12, 7, 4, 6);
	feather.closePath();
	// Hinge both vanes and the rib about the nib, keeping it on the page.
	const axis = new T.Vector3(1, 0, 0);
	profile(feather, 0, z, y, 2, marine, true).rotateOnWorldAxis(axis, tilt);
	profile(feather, 2 + gap, z, y, 1.1, pale, true).rotateOnWorldAxis(axis, tilt);
	tube(
		[
			[0, 0],
			[5, 10],
			[12, 20],
			[25, 33],
		].map(([u, v]) => {
			const p = new T.Vector3(3.3 + gap, v, -u).applyAxisAngle(axis, tilt);
			return [p.x, z + p.z, y + p.y];
		}),
		0.82,
		blue,
	);

}

// SQLite is a removable writing desk. All of its geometry is local to
// the cartridge. A single attachment point works for every host height.
export function sqlite(m, phase, read, { idle = 0, shake = 0 } = {}) {
	const { block, post, shaft, tube, box, strut } = m;
	const t = phase / 12,
		contact = ease(t * 5) - ease((t - 0.8) * 5);
	const advance = ease((t - 0.15) / 0.65);
	block(-1, 0, 5, 17, 36, 2.5, iron);
	for (const z of [-14, 14]) {
		block(-6, z, 6, 13, 4, 4, pewter);
		block(-8, z, 10, 6, 3, 2, marine);
	}
	for (const [y, w, d, c] of [
		[7, 15, 34, marine],
		[9, 15, 33, blue],
		[12, 14, 33, marine],
		[14, 15, 34, blue],
		[16, 15.4, 35, nickel],
	])
		block(0, 0, y + (y >= 14 ? 2 * Math.abs(shake) : 0), w, d, 2, c);
	block(7.68, 0, 12, 0.42, 23, 0.85, marine);
	if (phase) box(7.9, -9 + 18 * advance, 11.8, 0.4, 4, 1.24, lamp(read ? ice : mint));
	// The writing surface and the quill are the only exposed parts.
	for (const z of [-12, 12]) {
		shaft(0, z, 20, 2.8, 14, ivory, true);
		for (const x of [-7, 7]) shaft(x, z, 20, 2.95, 1, marine, true);
		shaft(7.6, z, 20, 1, 0.6, nickel, true);
	}
	block(0, 0, 18, 13, 23, 3, 0x865542);
	block(0, 0, 21, 11, 23, 1.6, ivory);
	for (let i = 0; i < 6; i++) {
		const z = -8 + i * 3;
		block(0, z, 22.6, 8, 0.37, 0.22, read || advance > i / 6 ? marine : 0xd0b98f);
	}
	// Return the pen to its raised rest at both ends of the stroke.
	const sweep = read ? 1 - advance : advance;
	const z = 9 - 18 * sweep * contact;
	const y = 23 + (1 - contact) * (10 + 4 * idle) + Math.abs(shake) * 3;
	// The ink line curls around the front feed roller to the pen rail.
	tube(
		[
			[7, 12, 14],
			[8.8, 15, 14],
			[7, 18, 17],
			[3, 18, 19],
			[-5, 17, 20],
			[-5, 12, 23],
		],
		0.62,
		pewter,
	);
	shaft(7.85, 12, 14, 1.1, 1.2, marine, true);
	block(-6, z, y - 3, 3, 6, 5, marine);
	post(-6, z, 22, 1.15, y - 22, pewter);
	for (const i of [-1, 1]) block(-6, z + 2 * i, y - 2, 3.4, 1, 3, blue);
	strut([-6, z, y], [1, z, y], 0.85, pewter);
	shaft(-5, 0, 23, 1, 24, iron);
	sqliteQuill(m, z, y, (0.45 - 0.86 * sweep) * contact);
	post(1, z, y, 1.45, 4, marine);
	if (phase) box(1, z, 22.8, 9, 0.9, 0.4, lamp(read ? ice : mint));
}
