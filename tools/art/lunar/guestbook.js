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

const enamel = { blue: 0x508ac1, deep: 0x305782, sky: 0x8dc6eb, ink: 0x213f63 };

// The platter stack and the warehouse use the same hydraulic head and trunk.
export function postgresHead(m, h, phase, read, idle = 0, shake = 0) {
	const { blue, deep, sky, ink } = enamel;
	const { post, block, shaft, casting, profile, strut, tube, wheel, smallScrew } = m;
	// Write on the viewer's left, read on the right. The slide follows
	// the image plane so the far ear clears the head, even on a small sprite.
	// Leave it extended while the trunk actually touches the ledger.
	const stroke = ease(phase / 3) - ease((phase - 9) / 3);
	// The central drive ends behind two hollow side castings. As a slide
	// extends it uncovers the pinion and both cylinder bores inside the head.
	casting(-9.6, -12, h + 5, 19.2, 32, 32, 4, ink);
	for (const s of [-1, 1]) {
		const reach = 0.17 * idle + (s === (read ? 1 : -1) ? stroke + shake * 0.16 : Math.abs(shake) * 0.38);
		const travelZ = s < 0 ? 23 : -13;
		const dx = s * 11 * reach,
			dz = travelZ * reach;
		const z0 = s < 0 ? 15 : 6;
		const bayZ = s < 0 ? 7.5 : 6;
		const zDrive = 8.6;
		const width = 21;
		const wall = panel(-4, 21, 32, 32, 5);
		wall.holes.push(panel(-bayZ, 20, width, 24, 3.2));
		profile(wall, s > 0 ? 9.6 : -15, 0, h, 5.4, deep, true);
		const lip = panel(-bayZ, 20, width + 2, 26, 4);
		lip.holes.push(panel(-bayZ, 20, width + 0.1, 24.1, 3.2));
		profile(lip, s > 0 ? 15.05 : -15.45, 0, h, 0.4, 0x4777a0, true);
		if (s > 0) for (const z of [-7.3, 18]) for (const y of [9, 31]) smallScrew(15.26, z, h + y, true);
		block(9.88 * s, bayZ, h + 8, 0.44, width, 24, dark);
		shaft(10.55 * s, zDrive, h + 19, 2.5, 3.6, pewter, true);
		const angle = s * reach * 2.4;
		const gearX = s > 0 ? 10.5 : -12.3;
		wheel(gearX, zDrive, h + 19, 5.55, 14, 0xae8465, angle, true);
		wheel(gearX, zDrive - 8.15, h + 19, 3.17, 8, nickel, Math.PI / 8 - (angle * 14) / 8, true);
		const ear = new T.Shape();
		ear.moveTo(s * 2, 0);
		ear.bezierCurveTo(s * 11, -4, s * 22, 14, s * 23, 27);
		ear.bezierCurveTo(s * 24, 41, s * 10, 39, s * 2, 34);
		ear.quadraticCurveTo(s * 0.5, 29, s * 0.5, 21);
		ear.closePath();
		const x = 15.5 * s;
		// An inset gear drives the upright from inside the moving ear.
		// The partial wheel stays visible through the far ear's front plate
		// even when the face obscures the socket on that side of the head.
		const hingeX = x + dx;
		const driveY = h + 24;
		profile(ear, hingeX, dz - 8, h + 3, 6.2, blue);
		const chamber = ear.clone();
		chamber.holes.push(panel(9.35 * s, 21, 16, 21, 3));
		profile(chamber, hingeX, dz - 1.8, h + 3, 5.8, blue);
		ear.holes.push(panel(8 * s, 21, 12, 17, 2));
		for (const [z, size, y, depth, c] of [
			[4, 0.934, 1.1, 0.68, sky],
			[4.7, 0.895, 1.8, 0.8, deep],
		]) {
			const mesh = profile(ear, x + dx, z + dz, h + 3 + y, depth, c);
			mesh.scale.set(size, size, 1);
		}
		profile(panel(9.35 * s, 21, 16, 21, 3), hingeX, dz - 1.8, h + 3, 0.4, dark);
		const hubX = hingeX + s * 10;
		shaft(hubX, dz, driveY, 2.4, 4, iron);
		// The slide moves a rack against the pitch circle of the pinion.
		const pitchRadius = 6.6 * 0.93;
		const rack = 6 * (reach - 0.5);
		wheel(hubX, dz + 0.1, driveY, 6.6, 16, 0x859d9f, (-s * rack) / pitchRadius);
		block(hingeX + 2.6 * s, dz + 1.25, driveY - 10 + rack, 1.4, 1.8, 20, nickel);
		for (let i = -4; i <= 4; i++)
			block(
				hingeX + 3.73 * s,
				dz + 1.25,
				driveY + rack + (tau * pitchRadius * i) / 16 - 0.52,
				0.95,
				1.6,
				1.04,
				pewter,
			);
		// A feed pipe follows the cast rim. Its clamps travel with the ear.
		const line = (u, v) => [x + dx + s * u, 6.2 + dz, h + 3 + v];
		tube([line(5, 10), line(9, 9), line(15, 16), line(18, 25), line(17, 31), line(12, 33)], 0.66, 0x6294b5);
		for (const [u, v] of [
			[5, 10],
			[12, 33],
		])
			shaft(x + dx + s * u, 6 + dz, h + 3 + v, 1.16, 1.9, deep);
		// Two parallel rods keep the ear upright. Each runs into a fixed
		// sleeve and ends at the travelling upright on the ear's inner lip.
		const mount = s * 18.5 + dx;
		post(mount, z0 + dz, h + 7, 1.9, 26, deep);
		for (const dy of [12, 27]) {
			const y = h + dy;
			shaft(mount, (z0 + 4) / 2 + dz, y, 2, z0 - 3, deep);
			const along = (u) => [s * (18.5 + u), z0 + (travelZ * u) / 11, y];
			const start = along(-7.5);
			const end = along(11 * reach);
			strut(start, end, dy === 27 ? 1.95 : 1.25, nickel);
			const sleeve = -0.8;
			strut(start, along(sleeve), dy === 27 ? 2.6 : 1.84, iron);
			strut(along(sleeve - 1), along(sleeve + 0.15), dy === 27 ? 2.8 : 2.1, pewter);
			strut(along(-4.45), along(-3.7), dy === 27 ? 2.88 : 2.2, 0x577b93);
			post(mount, z0 + dz, y - 1.7, 2.45, 3.4, blue);
		}
	}
	// The face is a single cast cover. Two small openings expose smoked
	// glass set back behind it. All signals stay on the reader and drums.
	casting(-14, 19.5, h + 7, 28, 29.7, 1.85, 6, blue);
	const face = new T.Shape();
	face.moveTo(-8, 7);
	face.lineTo(8, 7);
	face.quadraticCurveTo(14, 7, 14, 13);
	face.lineTo(14, 29);
	face.quadraticCurveTo(14, 37, 6, 37);
	face.lineTo(-6, 37);
	face.quadraticCurveTo(-14, 37, -14, 29);
	face.lineTo(-14, 13);
	face.quadraticCurveTo(-14, 7, -8, 7);
	for (const s of [-1, 1]) {
		const eye = new T.Path();
		eye.absellipse(s * 9, 23, 1.68, 2.2, 0, tau, true);
		face.holes.push(eye);
		block(s * 9, 21.8, h + 20.5, 4.5, 0.5, 5, dark);
	}
	profile(face, 0, 21.5, h, 1.45, blue);
	block(0, 4, h + 37, 17, 17, 0.18, 0x426580);
	if (shake) block(0, 4, h + 37.5 + 3.5 * Math.abs(shake), 16, 16, 0.5, deep);
	for (const x of [-6.6, 6.6]) for (const z of [-2, 10]) post(x, z, h + 37.22, 0.5, 0.25, pewter);
	for (const z of [-4, 12]) block(0, z, h + 37.21, 16, 0.27, 0.14, blue);
	for (const x of [-8, 8]) block(x, 4, h + 37.21, 0.27, 16, 0.14, blue);
	for (const z of [-0.5, 2.5, 5.5, 8.5]) {
		block(0, z, h + 37.22, 10, 0.95, 0.18, ink);
		block(0, z + 0.55, h + 37.33, 10, 0.32, 0.2, blue);
	}
	for (const s of [-1, 1]) {
		const x = s * 10;
		shaft(x, 22, h + 14, 2.72, 7, blue);
		shaft(x, 26, h + 14, 2.45, 0.85, deep);
		const tusk = [
			[x, 26, h + 14],
			[x + s * 2, 30, h + 11],
			[x + s * 4, 34, h + 11],
			[x + s * 6, 36, h + 15],
		];
		for (let i = 1; i < tusk.length; i++)
			strut(tusk[i - 1], tusk[i], 2.22 - 0.66 * (i - 1), ivory, 20, 2.22 - 0.66 * i);
	}
}

export function postgresTrunk({ part }, curve) {
	const { blue, deep } = enamel;
	part(new T.TubeGeometry(curve, 72, 4, 24, false), 0, 0, 0, finish(deep));
	const up = new T.Vector3(0, 1, 0);
	for (let i = 0; i <= 6; i++) {
		const at = i / 6,
			p = curve.getPointAt(at);
		const band = part(new T.CylinderGeometry(4.32, 4.32, 0.78, 32), p.x, p.z, p.y, finish(blue));
		band.quaternion.setFromUnitVectors(up, curve.getTangentAt(at));
	}
}

// A stack of indexed platters supports the elephant's cast head. Its
// articulated suction hose reaches for the record in the travelling drawer.
export function postgres(m, phase, tier, read, { idle = 0, shake = 0 } = {}) {
	const { post, block, ring, shaft, skid, drum, box, tube, part } = m;
	const { blue, deep, sky, ink } = enamel;
	const t = phase / 12;
	const motion = read ? 1 - t : t;
	const h = 21 + tier * 11.5;
	skid(deep);
	post(0, 0, 12, 29, h - 12, ink);
	// Broad, uninterrupted platter edges. A small registration tab travels
	// across the front face as a record is indexed.
	for (let i = 0; i < tier; i++) {
		const y = 13 + i * 11.5;
		post(0, 0, y, 30, 10, blue);
		ring(0, 0, y + 0.5, 30, 0.5, deep);
		ring(0, 0, y + 9.5, 29.9, 0.39, sky);
		const a = 1.35 - 0.62 * ease(motion);
		const x = Math.sin(a),
			z = Math.cos(a);
		block(x * 30, z * 30, y + 4, 7, 0.45, 1.55, deep).rotation.y = a;
		if (phase) box(x * 30.35, z * 30.35, y + 4, 5, 0.42, 1.55, lamp(read ? ice : mint)).rotation.y = a;
	}
	post(0, 0, h - 9, 31, 8, deep);
	post(0, 0, h - 1, 31, 2, blue);
	post(0, 0, h + 1, 29, 1.6, ink);
	// A narrow return line runs from the drawer along the edge of the drum.
	tube(
		[
			[13, 30, 18],
			[17, 29, 18],
			[22, 25, 18],
			[25, 22, 20],
			[26, 21, h - 4],
			[24, 20, h - 3],
		],
		0.83,
		pewter,
	);
	shaft(25.5, 21, h - 4, 1.5, 2, ink, true);
	// A curved access plate follows the motor housing under the ear.
	for (const [r, angle, c] of [
		[31.08, 0.65, ink],
		[31.34, 0.59, pewter],
	]) {
		part(new T.CylinderGeometry(r, r, 6.8, 24, 1, true, 1.46 - angle / 2, angle), 0, 0, h - 4.7, finish(c));
	}
	for (let i = -3; i <= 3; i++) {
		const a = 1.46 + i * 0.061;
		block(31.48 * Math.sin(a), 31.48 * Math.cos(a), h - 6.8, 0.92, 0.32, 4.3, iron).rotation.y = a;
	}
	for (const z of [-4.4, 11]) shaft(31.45 * Math.sqrt(1 - (z / 31.45) ** 2), z, h - 4.7, 0.61, 0.65, nickel, true);
	postgresHead(m, h, phase, read, idle, shake);
	// The record moves with the tray; reverse the same stroke to retrieve it.
	const extended = ease(motion / 0.28) - ease((motion - 0.6) / 0.35);
	const lower = ease((motion - 0.16) / 0.27) - ease((motion - 0.67) / 0.3);
	const travel = (1 - extended) * 12;
	block(0, 29, 12, 28, 5, 13, ink);
	block(0, 32, 14, 26, 2, 9, dark);
	for (const s of [-1, 1]) {
		block(s * 13, 39, 7, 2.3, 17, 8, deep);
		block(s * 13, 39, 15, 2.3, 17, 0.85, pewter);
		for (const z of [33, 39, 45]) post(s * 13, z, 15.85, 0.65, 0.5, iron);
	}
	block(0, 39 - travel, 15, 24, 15, 1.1, pewter);
	block(0, 46 - travel, 15, 24, 1.4, 3, blue);
	block(0, 46.7 - travel, 16, 8, 0.7, 1.2, sky);
	if (phase) {
		block(0, 39 - travel, 16.2, 18, 11, 1.2, ivory);
		for (let i = -1; i <= 1; i++) {
			const marked = read || t > 0.42 + i * 0.07;
			block(0, 39 - travel + 2 * i, 17.45, 13, 0.75, 0.3, marked ? blue : 0xc1b99a);
		}
	}
	// Swaged joints follow the tangent of a flexible trunk. Shorten the
	// bend when the nozzle is parked, keeping the last section vertical.
	const px = 10 * (1 - lower),
		pz = 38 - travel * 0.45,
		py = 18 + (1 - lower) * (h - 15);
	const curve = new T.CatmullRomCurve3([
		new T.Vector3(0, h + 20, 22),
		new T.Vector3(0, h + 18, 28),
		new T.Vector3(-2, (h + py) / 2 + 5, 31),
		new T.Vector3(px, py + 6, pz),
		new T.Vector3(px, py, pz),
	]);
	postgresTrunk(m, curve);
	post(px, pz, py, 4.7, 2, dark);
	drum(px, pz, py + 1, 4.8, 1, phase ? lamp(read ? ice : mint) : nickel);
}
