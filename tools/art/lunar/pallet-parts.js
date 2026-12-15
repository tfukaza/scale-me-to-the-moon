// Miniature launch cargo. The carriage, nest and actual part share the return
// deck's local origin. Each step raises the socket by one projected art pixel.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, pewter, nickel, ivory, lamp } from './mechanics.js';

export const names = ['Nose cone', 'Fins', 'Nozzle', 'Capsule', 'Fuel tank', 'Solar array'];
const red = 0xc34943,
	blue = 0x487fa5,
	alloy = 0x879296,
	tankPaint = 0x53998b;
const tilt = Math.asin(14 / 24);
const front = Math.PI / 4;
const along = (angle, x, y, z) => new T.Vector3(x, y, z).applyAxisAngle(new T.Vector3(0, 1, 0), angle);

function turn(object, angle, pitch = 0) {
	object.position.copy(along(angle, object.position.x, object.position.y, object.position.z));
	object.rotation.set(pitch, angle, 0, 'YXZ');
	return object;
}

function taper({ part }, y, h, r, top, c) {
	return part(new T.CylinderGeometry(top, r, h, 32), 0, 0, y + h / 2, finish(c));
}

function nose(m, y) {
	m.post(0, 0, y, 8.2, 2.1, red);
	m.post(0, 0, y + 2.1, 8.1, 2.1, ivory);
	taper(m, y + 4.2, 12.3, 8.1, 0.8, red);
	m.post(0, 0, y + 16.5, 0.8, 1, nickel);
}

// A matched pair of swept plates on a split titanium mounting rail.
function fins(m, y) {
	turn(m.block(0, 0, y, 16, 6, 2.2, pewter), front);
	for (const sign of [-1, 1]) {
		const wing = new T.Shape();
		wing.moveTo(sign, 0);
		wing.lineTo(sign * 9.6, 0);
		wing.lineTo(sign * 9.6, 4.3);
		wing.lineTo(sign * 3, 14.6);
		wing.lineTo(sign, 14.6);
		wing.closePath();
		const shape = new T.ExtrudeGeometry(wing, {
			depth: 3.7,
			bevelSize: 0.4,
			bevelThickness: 0.4,
			bevelSegments: 2,
		});
		turn(m.part(shape, 0, -1.85, y + 2, finish(blue)), front);
		turn(m.box(sign * 5.4, 2.2, y + 4, 8.1, 0.6, 1.65, lamp(0x96e6ff)), front);
		turn(m.block(sign * 2.1, 0, y + 16.7, 2.7, 4.1, 1, ivory), front);
	}
}

function nozzle(m, y) {
	// Open bell facing up, with a dark inner throat and a rolled lip.
	m.post(0, 0, y, 6.1, 2, alloy);
	m.post(0, 0, y + 2, 4, 3.6, dark);
	m.ring(0, 0, y + 3.8, 4.6, 1, nickel);
	taper(m, y + 5.6, 7.7, 4.3, 8.5, alloy);
	m.ring(0, 0, y + 9, 6.1, 0.7, 0x5e6974);
	m.post(0, 0, y + 13.3, 8.5, 1.3, alloy);
	m.post(0, 0, y + 14.6, 7.2, 0.3, 0x3e5259);
	m.post(0, 0, y + 14.9, 5.7, 0.2, 0x1d1623);
	m.ring(0, 0, y + 14.9, 8, 0.95, 0xd6d6c6);
}

function capsule(m, y) {
	m.post(0, 0, y, 8.4, 1.4, 0x314866);
	taper(m, y + 1.4, 10.5, 8.3, 5.7, 0xfff8df);
	taper(m, y + 11.9, 1.9, 5.7, 4.2, 0xd5dfdf);
	m.post(0, 0, y + 13.8, 4.1, 1.8, iron);
	m.post(0, 0, y + 15.6, 3.1, 0.6, nickel);
	const pitch = -0.34;
	for (const [distance, radius, color] of [
		[7, 4.3, dark],
		[7.6, 3.1, 0x258ecc],
	]) {
		const pane = m.part(
			new T.CylinderGeometry(radius, radius, 1, 28),
			0,
			distance,
			y + 7.8 + (distance - 7) * 0.35,
			color,
		);
		turn(pane, front, Math.PI / 2 + pitch);
	}
	turn(m.box(-0.9, 7.8, y + 8.8, 2.2, 0.65, 1.6, lamp(0xb5efff)), front, pitch);
}

function tank(m, y) {
	// Horizontal pressure vessel on two feet. The bands wrap the full shell.
	const angle = 0.24;
	for (const x of [-5, 5]) turn(m.block(x, 0, y, 2.5, 8, 4.5, dark), angle);
	const cylinder = (x, r, length, c) => {
		const body = m.post(x, 0, y + 7.5 - length / 2, r, length, c);
		turn(body, angle).rotation.z = Math.PI / 2;
	};
	cylinder(0, 6.6, 13.8, tankPaint);
	for (const sign of [-1, 1]) {
		cylinder(sign * 4.8, 6.9, 1.4, 0x343d43);
		cylinder(sign * 7.1, 5.6, 1.2, tankPaint);
		cylinder(sign * 7.9, 2.3, 0.7, nickel);
	}
	m.post(0, 0, y + 14, 1.8, 1.4, iron);
	m.post(0, 0, y + 15.4, 2.3, 1, 0xaac2be);
}

function solar(m, y) {
	m.post(0, 0, y, 3.3, 2.6, pewter);
	m.post(0, 0, y + 2.6, 1.35, 9, nickel);
	turn(m.block(0, 0, y + 9.6, 14, 1.5, 1.4, tankPaint), front);
	const pitch = -0.41;
	for (const x of [-5.15, 5.15]) {
		const panel = (dx, dy, z, width, height, depth, color) => {
			const offset = new T.Vector3(dx, dy, z).applyAxisAngle(new T.Vector3(1, 0, 0), pitch);
			turn(m.box(x + dx, offset.z, y + 10 + offset.y - height / 2, width, depth, height, color), front, pitch);
		};
		panel(0, 0, 0, 7.8, 13.8, 1.6, dark);
		for (const dx of [-1.8, 1.8])
			for (const dy of [-4.2, 0, 4.2]) panel(dx, dy, 0.9, 3.1, 3.45, 0.4, lamp(dx < 0 ? 0x8668ac : 0xa090c0));
	}
}

const parts = [nose, fins, nozzle, capsule, tank, solar];

// Empty sockets carry die-cut outlines recessed into dark circular inserts.
// The inlays lie on the XY drawing plane before being set into the deck.
const icons = [
	[
		[0, 8],
		[6, -5],
		[6, -7],
		[-6, -7],
		[-6, -5],
	],
	[
		[-1, 8],
		[-2, 8],
		[-8, -3],
		[-8, -6],
		[8, -6],
		[8, -3],
		[2, 8],
		[1, 8],
		[1, -4],
		[-1, -4],
	],
	[
		[-7, 7],
		[7, 7],
		[7, 4],
		[3, -4],
		[5, -5],
		[5, -7],
		[-5, -7],
		[-5, -5],
		[-3, -4],
		[-7, 4],
	],
	[
		[-4, 7],
		[4, 7],
		[7, -6],
		[-7, -6],
	],
	[
		[-8, 3],
		[-5, 5],
		[-2, 5],
		[-2, 7],
		[2, 7],
		[2, 5],
		[5, 5],
		[8, 3],
		[8, -3],
		[5, -5],
		[-5, -5],
		[-8, -3],
	],
	[
		[-8, 6],
		[-2, 6],
		[-2, 1],
		[2, 1],
		[2, 6],
		[8, 6],
		[8, -6],
		[2, -6],
		[2, -1],
		[-2, -1],
		[-2, -6],
		[-8, -6],
	],
];
function template(m, index) {
	m.post(0, 0, 1.8, 8.9, 1.2, dark);
	const shape = new T.Shape(icons[index].map(([x, y]) => new T.Vector2(x * 0.9, y * 0.9)));
	if (index === 3) shape.holes.push(new T.Path().absarc(0, 0, 3.3, 0, Math.PI * 2, true));
	const plate = new T.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
	turn(m.part(plate, 0, 0, 3, lamp(0x97adae)), front, -Math.PI / 2);
	if (index === 0) turn(m.box(0, 3, 3.4, 10, 1.6, 0.3, dark), front);
	if (index === 2) turn(m.box(0, -4.8, 3.4, 10, 2.6, 0.3, dark), front);
	if (index === 4) for (const x of [-4, 4]) turn(m.box(x, 0, 3.4, 1.6, 10, 0.3, dark), front);
	if (index === 5) for (const x of [-5, 5]) turn(m.box(x, 0, 3.4, 6, 1.7, 0.3, dark), front);
}

// Check the actual rotated vertices, since a rotated bounding box around a
// rounded part overstates its footprint. Model X/Z stay inside an 18-unit die.
function clearance(scene, first, floor, limit) {
	const v = new T.Vector3();
	for (const mesh of scene.children.slice(first)) {
		mesh.updateMatrix();
		const points = mesh.geometry.attributes.position;
		for (let i = 0; i < points.count; i++) {
			v.fromBufferAttribute(points, i).applyMatrix4(mesh.matrix);
			if (Math.max(Math.abs(v.x), Math.abs(v.z)) > 9.0001 || v.y > floor + limit + 0.0001)
				throw new Error('Part outside die at ' + v.toArray().join(', '));
		}
	}
}

export function partFrame(index, frame) {
	return releaseFrame(
		(m, count, _, scene) => {
			const first = count();
			if (frame === -1) {
				template(m, index);
				return clearance(scene, first, 0, 4);
			}
			const height = 3 + frame / Math.cos(tilt);
			m.post(0, 0, 1, 5.3, height - 1, iron);
			m.post(0, 0, height - 1.1, 7, 1.1, pewter);
			parts[index](m, height);
			clearance(scene, first, height, 18);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}

// The coupling press uses the same meshes before the lift plate is attached.
export { tank, nozzle, clearance };
