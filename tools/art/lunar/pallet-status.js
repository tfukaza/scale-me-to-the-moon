// A two-column mechanical annunciator. The seals stay bolted to the
// frame while the enamel leaves turn independently on a common axle.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { finish } from './clockwork.js';

const bronze = 0xcb873d;
const point = (u, d, h) => [(u + d) * Math.SQRT1_2, (d - u) * Math.SQRT1_2, h];
function face(m, u, d, h, width, depth, height, material) {
	const mesh = m.box(
		...point(u, d, h),
		width,
		depth,
		height,
		typeof material === 'number' ? finish(material) : material,
	);
	mesh.rotation.y = Math.PI / 4;
}
function emblem(m, u, d, h, shape, color) {
	shape.rotateY(Math.PI / 4);
	m.part(shape, ...point(u, d, h), lamp(color));
}
function rack(m, store) {
	const enamel = store ? 0x376da2 : 0xab4931;
	// Connecting shoe, cast housing and shielded sockets.
	face(m, 0, -8, 1, 41, 25, 5, iron);
	face(m, 0, 0, 5, 47, 13, 34, enamel);
	face(m, 0, 0, 38, 48, 14, 2, pewter);
	face(m, 0, 6, 39, 47, 2, 1, nickel);
	for (const side of [-1, 1]) {
		face(m, side * 21, 0, 39, 3, 14, 2, bronze);
		m.post(...point(side * 21, 0, 41), 1, 1, nickel);
	}
	for (let i = -2; i <= 2; i++) face(m, i * 4, 0, 40, 2, 7, 0.6, dark);
	face(m, 0, 0, 36, 49, 15, 2, enamel);
	face(m, 0, 7, 2, 49, 9, 2, pewter);
	for (const side of [-1, 1]) {
		const u = side * 10;
		face(m, u, 7, 16, 19, 3, 20, dark);
		face(m, u, 7, 4, 18, 3, 12, iron);
		face(m, u, 9, 4.7, 16, 1, 10.6, lamp(0xffe8bb));
		emblem(
			m,
			u,
			9.7,
			10,
			new T.CircleGeometry(side < 0 ? 5.5 : 4.2, side < 0 ? 4 : 24),
			side < 0 ? 0x008279 : 0xd85114,
		);
		face(m, side * 22, 7, 5, 4, 6, 32, enamel);
		face(m, side * 22, 8, 22, 4, 8, 8, bronze);
		m.post(...point(side * 22, 11, 23), 1.4, 6, nickel);
	}
	face(m, 0, 8, 25, 43, 3, 2, nickel);
}
function leaf(m, u, state) {
	const ink = 0x12232c;
	const color =
		state === 'Completed' ? 0x7ff3af : state === 'Running' ? 0xffc453 : state === 'Queued' ? 0xfff1cc : 0xff6856;
	face(m, u, 10, 17, 17, 2.5, 18, pewter);
	face(m, u, 11.5, 17.5, 16, 1, 17, lamp(state === 'Completed' ? color : ink));
	const mark = (x, h, w, b) => face(m, u + x, 12.3, h, w, 0.5, b, lamp(color));
	if (state === 'Queued' || state === 'Running') {
		for (const side of [-1, 1]) {
			mark(0, 25 + side * 5.5, 12, 2.5);
			mark(side * 4.8, 21, 2.4, 10);
		}
		if (state === 'Running') mark(-2.2, 20, 3.5, 11);
	} else if (state === '404') mark(0, 24.5, 12, 3.8);
	else {
		const path = new T.Shape();
		const points =
			state === 'Completed'
				? [
						[-7, 0],
						[-5, 3],
						[-2, -1],
						[5, 8],
						[7, 5],
						[-2, -7],
					]
				: [
						[-6, 4],
						[-4, 7],
						[0, 2],
						[4, 7],
						[6, 4],
						[2, 0],
						[6, -4],
						[4, -7],
						[0, -2],
						[-4, -7],
						[-6, -4],
						[-2, 0],
					];
		path.moveTo(...points[0]);
		for (const p of points.slice(1)) path.lineTo(...p);
		path.closePath();
		emblem(m, u, 12.8, 26, new T.ShapeGeometry(path), state === 'Completed' ? ink : color);
	}
}
// Archive slips fan out through two slots in the roof of the reader.
// The front slip stays keyed to the same job even on a replacement.
function file(m, u, count) {
	for (let i = 0; i < count; i++) {
		const rise = 40 + 6 * (count - i - 1);
		const d = 1 - 3 * (count - i - 1);
		face(m, u, d, rise, 17.5, 1.5, 24, iron);
		face(m, u, d + 0.9, rise, 15.4, 1.2, 22, lamp(0xffedc6));
		face(m, u, d + 1.6, rise + 8, 13, 0.8, 2.6, lamp(u < 0 ? 0x08867b : 0xdf5818));
		face(m, u - 1, d + 1.6, rise + 4, 10, 0.8, 1.2, iron);
		face(m, u - 3, d + 1.6, rise + 1, 6, 0.8, 1.2, iron);
	}
}
export function statusFrame(site, slot, state, step) {
	const store = site === 'store';
	const angle = ((store ? 1 : -1) * Math.PI) / 7;
	const u = slot ? 10 : -10;
	const [ax, az, h] = point(u, 10, 26);
	const pivot = new T.Vector3(ax, h, az);
	const hinge = new T.Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2);
	const axis = new T.Vector3(0, 1, 0);
	const [x, z] = point(store ? 48 : -32, store ? 41 : 45, 0);
	return releaseFrame(
		(m, head, move, scene) => {
			const first = head();
			if (typeof state === 'number') file(m, u, state);
			else if (state) leaf(m, u, state);
			else rack(m, store);
			for (const mesh of scene.children.slice(first)) {
				if (step) {
					const pitch = step * 0.22;
					mesh.position.sub(pivot).applyAxisAngle(hinge, pitch).add(pivot);
					mesh.rotateOnWorldAxis(hinge, pitch);
				}
				mesh.position.applyAxisAngle(axis, angle);
				mesh.position.x += x;
				mesh.position.z += z;
				mesh.rotateOnWorldAxis(axis, angle);
			}
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
