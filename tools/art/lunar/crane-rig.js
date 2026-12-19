import * as T from 'three';
import { projectPoint } from './infrastructure.js';

// The crane faces out across the west corner of the study deck. The entire
// turntable rotates in model space. The shared foundation never turns.
export const bearing = pose => 0.45 + 0.13 * Math.sin(pose * Math.PI / 8);
export const rig = {
	width: 344,
	height: 216,
	origin: [264, 176],
	poses: 17,
	columns: 5,
	tail: { x: 8, width: 64, height: 64 },
};
export const sheave = 11;
export const boomLength = 214;
export const axle = [-22, 0, 58];
export const mast = [3, 0, 133];

// A point measured along, across and above the hinged jib.
const elevation = (pose) => ((8 + (5 * pose) / (rig.poses - 1)) * Math.PI) / 180;
export function jib(pose) {
	const angle = elevation(pose);
	const c = Math.cos(angle),
		s = Math.sin(angle);
	return (u, z, h) => [axle[0] - u * c + h * s, z, axle[2] + u * s + h * c];
}

const point = ([x, z, h]) => new T.Vector3(x, h, z);
export const toDeck = (p, pose) => p.applyAxisAngle(new T.Vector3(0, 1, 0), bearing(pose));

// Both jackets follow their own tangent around a grooved pulley. Below
// the bend the suspended length bows under its own weight and settles
// onto fixed vertical runs before the first repeating course.
export function opticalRun(pose, side, span = boomLength, vertical = false) {
	const at = jib(pose);
	const z = side * 8,
		u = span + side * 6;
	const centre = at(u, z, 0);
	const points = [];
	for (let i = 0; i <= 20; i++) {
		const t = i / 20;
		points.push(at(u * t, z, sheave + (1 - t) * 6 + 3 * Math.sin(t * Math.PI)));
	}
	const start = elevation(pose);
	for (let i = 1; i <= 20; i++) {
		const a = start - ((Math.PI / 2 + start) * i) / 20;
		points.push([centre[0] + sheave * Math.sin(a), z, centre[2] + sheave * Math.cos(a)]);
	}
	const x0 = centre[0] - sheave;
	// An unrestrained drop leaves the sheave vertically at every angle.
	// Only the studio's tethered rig below has a fixed lower endpoint.
	if (vertical) {
		for (let y = centre[2] - 5; y >= -360; y -= 5) points.push([x0, z, y]);
		return new T.CatmullRomCurve3(points.map(point));
	}
	// Keep the bottom of the hanging run fixed in deck space as the turntable swings.
	const end = point([axle[0] - span - side * 7, z, 0]).applyAxisAngle(new T.Vector3(0, 1, 0), bearing(0) - bearing(pose));
	const x1 = end.x;
	for (let i = 1; i <= 28; i++) {
		const t = i / 28;
		const bow = (1.8 + pose / 4) * Math.sin(t * Math.PI) ** 2;
		points.push([x0 + (x1 - x0) * t * t * (3 - 2 * t) - bow, z + (end.z - z) * t * t * (3 - 2 * t), centre[2] - (centre[2] + 90) * t]);
	}
	for (let y = -100; y >= -360; y -= 10) points.push([x1, end.z, y]);
	return new T.CatmullRomCurve3(points.map(point));
}

// Project the crest of the visible glass in the same orientation as the
// meshes. Store evenly spaced samples for the light travelling to the drum.
export function strand(curve, offset) {
	const points = curve.points.map((p, i) => {
		const tangent = curve.points[Math.min(i + 1, curve.points.length - 1)]
			.clone()
			.sub(curve.points[Math.max(0, i - 1)])
			.normalize();
		return p.clone().add(new T.Vector3(-tangent.y * offset * 0.22, -tangent.x * offset * 0.36, offset));
	});
	return new T.CatmullRomCurve3(points);
}

export function cranePath(pose) {
	const line = strand(opticalRun(pose, 1), 3.7);
	const path = [];
	for (const sample of line.getSpacedPoints(180)) {
		const p = toDeck(sample, pose);
		const [x, y] = projectPoint(p.x, p.z, p.y);
		// The repeated drop has a fixed glass line, even as the tangent above turns.
		if (pose && y >= rig.height - rig.origin[1]) {
			path.push(cranePath(0).at(-2), y);
		} else path.push(x, y);
		if (y >= rig.height - rig.origin[1]) break;
	}
	return path;
}
