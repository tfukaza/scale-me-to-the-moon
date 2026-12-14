// Shared foundry tooling. Arguments are (x, z, elevation) in the same units
// as RabbitMQ. Front faces +Z, the right service bay faces +X.
import * as T from 'three';
import { castings, finish } from './clockwork.js';

export const iron = 0x32404a,
	dark = 0x16242e,
	nickel = 0x9aaba6,
	pewter = 0x687d81,
	ivory = 0xffebc7,
	mint = 0x8bfac1,
	ice = 0x85d6ff;
export const tau = Math.PI * 2;
export const ease = (t) => {
	const u = Math.min(1, Math.max(0, t));
	return u * u * (3 - 2 * u);
};
const lamps = new Map();
export function lamp(color) {
	if (!lamps.has(color)) lamps.set(color, new T.MeshBasicMaterial({ color }));
	return lamps.get(color);
}

// Local face coordinates. On a right-facing extrusion u points towards -Z.
// The same contour can form the outer plate or a through-cut in a thicker one.
export function panel(u, v, width, height, r) {
	const l = u - width / 2,
		b = v - height / 2,
		right = l + width,
		top = b + height;
	const shape = new T.Shape();
	shape.moveTo(l + r, b);
	shape.lineTo(right - r, b);
	shape.quadraticCurveTo(right, b, right, b + r);
	shape.lineTo(right, top - r);
	shape.quadraticCurveTo(right, top, right - r, top);
	shape.lineTo(l + r, top);
	shape.quadraticCurveTo(l, top, l, top - r);
	shape.lineTo(l, b + r);
	shape.quadraticCurveTo(l, b, l + r, b);
	shape.closePath();
	return shape;
}

export function mechanism(tools) {
	const cast = castings(tools);
	const { block, post, shaft, smallScrew } = cast;
	const { part, pipe } = tools;
	function tube(path, r, color) {
		pipe(path, r, finish(color));
	}
	function ring(x, z, y, r, wire, color, axis = 'y') {
		const m = part(new T.TorusGeometry(r, wire, 10, 64), x, z, y, finish(color));
		if (axis === 'y') m.rotation.x = Math.PI / 2;
		if (axis === 'x') m.rotation.y = Math.PI / 2;
		return m;
	}
	function spring(x, z, y, r, h, turns, gauge, color) {
		const points = Array.from({ length: turns * 16 + 1 }, (_, i) => {
			const a = (tau * i) / 16;
			return new T.Vector3(x + Math.cos(a) * r, y + (h * i) / (turns * 16), z + Math.sin(a) * r);
		});
		part(new T.TubeGeometry(new T.CatmullRomCurve3(points), turns * 20, gauge, 8, false), 0, 0, 0, finish(color));
	}
	function strut(a, b, r, c, segments = 16, endR = r) {
		const p = new T.Vector3(a[0], a[2], a[1]),
			q = new T.Vector3(b[0], b[2], b[1]);
		const m = part(
			new T.CylinderGeometry(endR, r, p.distanceTo(q), segments),
			(a[0] + b[0]) / 2,
			(a[1] + b[1]) / 2,
			(a[2] + b[2]) / 2,
			finish(c),
		);
		m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize());
		return m;
	}
	function boss(x, z, y, r, side = false) {
		for (const [offset, scale, c] of [
			[0, 1, dark],
			[0.7, 0.84, pewter],
			[1.4, 0.68, iron],
			[2, 0.34, nickel],
		]) {
			shaft(x + (side ? offset : 0), z + (side ? 0 : offset), y, r * scale, 1.2, c, side);
		}
		smallScrew(x + (side ? 2.8 : 0), z + (side ? 0 : 2.8), y, side);
	}
	function skid(c) {
		for (const [width, h, tint] of [
			[68, 6, dark],
			[67, 7, pewter],
			[66, 8, iron],
			[66, 10, c],
			[64, 11, nickel],
		])
			tools.plate(width, h, finish(tint), h === 8 ? 2 : 1);
		for (const x of [-28, 28])
			for (const z of [-28, 28]) {
				post(x, z, 12, 1, 0.2, pewter);
				post(x, z, 12.2, 0.5, 0.2, nickel);
			}
	}
	function rail(x, z, y, w, d) {
		block(x, z, y, w, d, 1.1, dark);
		for (let u = -w / 2 + 1.5; u < w / 2; u += 3) {
			shaft(x + u, z, y + 2.1, 1.31, d, Math.round(u) % 2 ? nickel : pewter);
		}
		for (const sign of [-1, 1]) {
			block(x, z + (sign * d) / 2, y, w, 1.3, 3, iron);
			block(x, z + (sign * d) / 2, y + 3, w, 0.95, 0.45, nickel);
		}
	}
	// Six-sided turned parts, with concentric bevels and rings.
	function hex(x, z, y, r, h, c, top = r) {
		return part(new T.CylinderGeometry(top, r, h, 6), x, z, y + h / 2, finish(c));
	}
	return { ...tools, ...cast, tube, ring, spring, strut, boss, skid, rail, hex };
}
