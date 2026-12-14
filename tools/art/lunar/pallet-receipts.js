import * as T from 'three';
import { projectPoint } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp, ease } from './mechanics.js';
import { finish } from './clockwork.js';

const blue = 0x3a74ad,
	navy = 0x1c426a,
	brass = 0xd99946,
	rust = 0xae4c29;
const ray = Math.SQRT1_2;
const point = (u, d, h) => [(u + d) * ray, (d - u) * ray, h];
function face(m, u, d, h, w, depth, height, color) {
	const part = m.box(...point(u, d, h), w, depth, height, typeof color === 'number' ? finish(color) : color);
	part.rotation.y = Math.PI / 4;
	return part;
}

// Matching stamped stubs at the broker and the unique insert press.
// The long top edge and two perforations remain visible over the lip.
export function paper(m, k) {
	face(m, 0, 0, 0, 13.8, 1.4, 20, iron);
	face(m, 0, 1, 0, 12.5, 1, 19, lamp(0xffecc4));
	for (const s of [-1, 1]) face(m, s * 4.6, 1.8, 15.3, 1.6, 0.5, 1.8, dark);
	const seal = new T.CircleGeometry(k ? 4.3 : 5.8, k ? 20 : 4, Math.PI / 2);
	seal.rotateY(Math.PI / 4);
	m.part(seal, ...point(0, 1.7, 9.2), lamp(k ? 0xd85114 : 0x008279));
	face(m, 0, 1.7, 1.4, 8, 0.5, 1.4, lamp(0x534131));
}
function throat(m) {
	// A cast throat joins the circular hatch to the roller behind the paper.
	m.shaft(43, -24, 14, 10.5, 9, navy, true);
	m.shaft(45, -24, 14, 9, 4, nickel, true);
	m.block(46, -22, 7, 17, 33, 14, navy);
	m.block(46, -22, 20, 16, 32, 4, blue);
	m.shaft(46, -22, 25, 3.1, 28, nickel);
	for (const z of [-36, -8]) m.shaft(46, z, 25, 4, 3, brass);
	m.strut([41, -30, 2], [58, -30, 15], 3.5, iron);
}
function printer(m, die, phase) {
	const stroke = ease(phase / 6);
	face(m, 52, 29, 0, 46, 19, 5, iron);
	face(m, 52, 29, 5, 45, 17, 14, blue);
	face(m, 52, 29, 18, 46, 18, 2, nickel);
	face(m, 52, 29, 20, 44, 10, 1, dark);
	for (const u of [38, 52, 66]) {
		face(m, u, 30, 20, 13, 4, 2, iron);
		face(m, u, 30, 22, 12, 2, 1, dark);
	}
	for (const u of [30, 74]) {
		face(m, u, 29, 4, 3, 17, 19, navy);
		face(m, u, 29, 22, 3, 17, 2, brass);
	}
	for (const u of [32, 72]) m.post(...point(u, 39, 6), 1.8, 12, nickel);
	face(m, 52, 38, 6, 31, 3, 9, navy);
	for (let j = -2; j <= 2; j++) face(m, 52 + j * 5, 40, 7, 2, 1, 7, pewter);
	// Die face under spring pressure. Blank, buyer profile or two order marks.
	face(m, 52, 40, 8 + stroke * 4, 18, 5, 11, brass);
	face(m, 52, 43, 9 + stroke * 4, 15, 1, 9, dark);
	const light = lamp(stroke > 0.6 ? 0xffffff : 0xffc465);
	const detail = (u, v, w, h) => face(m, 52 + u, 44, 10 + v + stroke * 4, w, 1, h, light);
	if (die === 1) {
		detail(0, 4, 4, 4);
		detail(0, 0, 9, 3);
	}
	if (die === 2) {
		detail(-3, 0, 3, 7);
		detail(3, 0, 3, 7);
	}
	if (!die) detail(0, 3, 8, 2);
}
// A separate front casting occludes the bottom of the indexed paper.
function lip(m) {
	face(m, 52, 34, 18.3, 42, 3.7, 4, navy);
	face(m, 52, 35, 22.3, 42, 3, 1.4, nickel);
	for (const u of [31, 45, 59, 73]) face(m, u, 35, 20, 2, 4, 5, brass);
}
function catchBlock(m, late, step, front) {
	const grip = ease(step / 6);
	const u = -22;
	if (!front) {
		face(m, u, 43, 8, 28, 14, 13, iron);
		face(m, u, 43, 20, 27, 14, 2, nickel);
		face(m, u, 43, 22, 18, 8, 1, dark);
		const end = u + (late ? 10 : -10);
		m.strut(point(u, 48, 9), point(end, 50, 16), 1.55, pewter);
		face(m, end, 50, 15, 5, 5, 5, rust);
		for (const s of [-1, 1]) face(m, u + s * 12, 44, 12, 4, 14, 14, brass);
	} else {
		for (const s of [-1, 1]) {
			const x = u + s * (11 - 5 * grip);
			face(m, x, 49, 20, 5, 6, 8, rust);
			face(m, x, 49, 28, 5.5, 6, 1.7, brass);
			face(m, x, 53, 22, 4, 2, 4, lamp(grip > 0.5 ? 0xffc560 : 0x68e7c7));
		}
	}
}
// Angle the press toward the equipment side. Model the slotted rack, the
// front lip, and every paper in the same frame, including the yaw of the die.
const axis = new T.Vector3(0, 1, 0);
const angle = Math.PI / 6;
function vertex(u, d, h) {
	const [x, z, y] = point(u, d, h);
	return new T.Vector3(x, y, z);
}
const pivot = vertex(52, 29, 0);
function turn(p, origin, yaw = angle) {
	return p.sub(origin).applyAxisAngle(axis, yaw).add(origin);
}
export function positions() {
	return [38, 52, 66].map((u) => {
		const p = turn(vertex(u, 30, 21), pivot);
		return projectPoint(p.x, p.z, p.y);
	});
}
export function receiptFrame(name, i) {
	return releaseFrame(
		(m, head, move, scene) => {
			if (name === 'press') throat(m);
			const first = head();
			if (name === 'paper') paper(m, i % 2);
			if (name === 'press') printer(m, Math.floor(i / 7), i % 7);
			if (name === 'lip') lip(m);
			if (name === 'catch') catchBlock(m, i === 1, 0, false);
			if (name === 'jaws') catchBlock(m, false, i, true);
			const clamp = name === 'jaws' || name === 'catch';
			const origin = clamp ? vertex(-22, 43, 0) : name === 'paper' ? vertex(0, 0, 0) : pivot;
			const yaw = clamp ? -angle : name === 'paper' && i < 2 ? 0 : angle;
			for (const mesh of scene.children.slice(first)) {
				turn(mesh.position, origin, yaw);
				mesh.rotateOnWorldAxis(axis, yaw);
			}
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
