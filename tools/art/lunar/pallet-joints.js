// The receiving deck mates its two pieces at a square or round keyed socket.
// Model the two halves at the same scale as single cargo in pallet-parts.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, lamp } from './mechanics.js';
import { tank, nozzle, clearance } from './pallet-parts.js';

const tilt = Math.asin(14 / 24);
const step = 1 / Math.cos(tilt);
const paint = [0x42baff, 0xffcb42];
const trim = [0x14419b, 0x9c5515];

// The face is normal to the foundry camera. A dark lip keeps the small badge
// distinct from the enamel on either part and the rollers in the well.
function badge(m, key, y) {
	const axis = new T.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
	const face = (radius, depth, height, color, ring = false) => {
		const sides = key ? 32 : 4;
		const shape = new T.Shape();
		for (let i = 0; i < sides; i++) {
			const angle = (2 * Math.PI * i) / sides;
			const x = Math.cos(angle) * radius,
				y = Math.sin(angle) * radius;
			if (i) shape.lineTo(x, y);
			else shape.moveTo(x, y);
		}
		shape.closePath();
		if (ring) shape.holes.push(new T.Path().absarc(0, 0, 1.95, 0, Math.PI * 2, true));
		const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
		const pos = axis.clone().multiplyScalar(6.4 + height * Math.cos(tilt));
		const plate = m.part(geo, pos.x, pos.z, y + height * Math.sin(tilt), lamp(color));
		plate.rotation.set(-tilt, Math.PI / 4, 0, 'YXZ');
	};
	face(key ? 5.1 : 5.5, 0.4, 0, 0x0d1620);
	face(key ? 4.1 : 4.5, 0.35, 0.4, paint[key], !!key);
	if (!key) face(2.35, 0.2, 0.75, 0xb5faff);
}

// Turn on a transverse trunnion. Raise the centre by the projected
// radius of the flared lip so it never passes through the anvil.
function bell(m, key, turn, scene, count, plug = 1) {
	const angle = turn * Math.PI;
	const axle = new T.Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2);
	const half = 15.75 / 2;
	const seat = 3 + step + (3.1 - 3 - step) * turn;
	const center = seat + half * Math.abs(Math.cos(angle)) + 8.55 * Math.sin(angle);
	const start = count();
	nozzle(m, 0);
	for (const mesh of scene.children.slice(start)) {
		mesh.position.y -= half;
		mesh.position.applyAxisAngle(axle, angle);
		mesh.position.y += center;
		mesh.rotateOnWorldAxis(axle, angle);
	}
	m.post(0, 0, 1, 7.8, 2, iron);
	m.post(0, 0, 2.3, 8.25, 0.8, nickel);
	if (!plug) return;
	m.post(0, 0, 18.85, 6.25, 1.35, trim[key]);
	// The plug and receiving collar share their actual keyed profile.
	const sides = key ? 32 : 4;
	const radius = key ? 3.7 : 4.85;
	m.part(new T.CylinderGeometry(radius, radius, 4 * plug, sides), 0, 0, 20.2 + 2 * plug, lamp(paint[key]));
}

function socketTank(m, key, gap) {
	const sides = key ? 32 : 4;
	const radius = key ? 3.7 : 4.85;
	const mating = 20.2 + step * gap;
	const socket = new T.Shape().absarc(0, 0, 7.6, 0, Math.PI * 2, false);
	const hole = new T.Path();
	for (let i = 0; i < sides; i++) {
		const angle = (2 * Math.PI * i) / sides;
		const x = Math.cos(angle) * (radius + 0.35),
			y = Math.sin(angle) * (radius + 0.35);
		if (i) hole.lineTo(x, y);
		else hole.moveTo(x, y);
	}
	hole.closePath();
	socket.holes.push(hole);
	const casting = m.part(
		new T.ExtrudeGeometry(socket, { depth: 4, bevelEnabled: false }),
		0,
		0,
		mating,
		trim[key],
	);
	casting.rotation.x = -Math.PI / 2;
	m.ring(0, 0, mating + 0.9, 7.45, 0.72, lamp(paint[key]));
	tank(m, mating + 4);
}

// A replaceable batch plate below each connector. Model both sides at
// the release camera pitch, sharing the existing joint's optical center.
function band(m, count) {
	const up = new T.Vector3(0, 1, 0);
	const plate = (x, w, h, material, z) => {
		const mesh = m.box(x, 0, 4 - h / 2, w, 1, h, material);
		mesh.rotation.set(-tilt, Math.PI / 4, 0, 'YXZ');
		mesh.position.applyAxisAngle(up, Math.PI / 4);
		mesh.translateZ(z);
	};
	plate(0, 14, 7, nickel, 0);
	plate(0, 12, 6, dark, 1);
	for (let i = 0; i < count; i++) plate((2 * i + 1 - count) * 3, 3, 5, lamp(0x72fce1), 2);
}

export function jointFrame(key, gap) {
	return releaseFrame(
		(m, count, _, scene) => {
			if (gap === -2) return band(m, key + 1);
			const first = count();
			if (gap >= 0) {
				bell(m, key, 1, scene, count);
				socketTank(m, key, gap);
			}
			badge(m, key, gap < 0 ? 6 : 13.7);
			clearance(scene, first, 0, gap < 0 ? 12 : 41 + step * gap);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}

// The keyed pin can only extend after the nozzle has turned all the way.
export function turnFrame(key, turn, plug) {
	return releaseFrame(
		(m, count, _, scene) => bell(m, key, turn, scene, count, plug),
		160,
		176,
		80,
		122,
		6,
	).data;
}
