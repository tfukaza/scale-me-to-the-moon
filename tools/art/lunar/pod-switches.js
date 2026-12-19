import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, ivory, lamp, panel, tau } from './mechanics.js';

const blue = 0x317dc6, green = 0x259865, gold = 0xffc15b, copper = 0xc56a32;

// A one-tile switchbox. The handle rocks about the same two bearings on
// all three fittings. The flags share a separate socket behind the lever.
function housing({ plate, post, block, box, shaft, strut }, on, blocked) {
	plate(33.5, -4.1, dark, 1.2);
	plate(33, -2.9, pewter, 2.2);
	plate(32.8, -0.7, blocked ? lamp(0xffad3c) : nickel, 1.6);
	plate(30, 0.9, dark, 0.55);
	plate(28, 1.45, iron, 0.5);
	for (const x of [-12, 12]) for (const z of [-12, 12]) {
		post(x, z, 1.95, 1.65, 0.6, dark);
		post(x, z, 2.55, 1.25, 0.8, ivory);
	}
	block(12.5, 0, 1.95, 5, 18, 1.6, dark);
	shaft(12.5, 0, 4, 2.65, 6, pewter, true);
	shaft(15.8, 0, 4, 1.45, 1, nickel, true);
	const tip = on ? -8 : 2;
	strut([12.5, 0, 4], [12.5, tip, 9], 1.5, nickel);
	shaft(12.5, tip, 9, 3, 6, on ? 0x57dbb1 : ivory, true);
	shaft(15.7, tip, 9, 2, 0.8, ivory, true);
	block(1, -13, 1.95, 8, 4, 2.1, pewter);
	if (blocked) {
		post(1, -13, 4, 1.6, 14, nickel);
		block(1, -13, 11.6, 14.2, 3.4, 9.6, dark);
		box(1, -12.9, 12.5, 12.5, 3.8, 8.2, lamp(0xffb527));
		block(1, -10.9, 12.5, 3.1, 0.5, 8, dark).rotation.z = -0.34;
	}
}

function cpu({ block, box }) {
	const x = -2.6;
	block(x, 0, 1.95, 19, 19, 4.2, dark);
	for (const side of [-1, 1]) for (const pin of [-7, -2.3, 2.3, 7]) {
		block(x + pin, side * 11, 2.2, 2.6, 4.5, 2.9, ivory);
		block(x + side * 10.5, pin, 2.2, 3.6, 2.6, 2.9, ivory);
	}
	block(x, 0, 5.5, 19.6, 19.6, 4.3, blue);
	block(x, 0, 9.8, 13, 13, 1.7, 0xb0d2db);
	block(x, 0, 11.5, 10, 10, 1.1, 0x21527b);
	box(x, 0, 12.6, 7, 7, 0.5, lamp(0x82c7ff));
}

// Both the fans and the coin slide into slotted, tilted guide shoes.
const axis = new T.Vector3(1, 0, 0);
function lean(scene, start, angle, z, y) {
	for (let i = start; i < scene.children.length; i++) {
		const mesh = scene.children[i];
		mesh.position.applyAxisAngle(axis, angle);
		mesh.rotateOnWorldAxis(axis, angle);
		mesh.position.y += y;
		mesh.position.z += z;
	}
}

function gpu({ block, profile, shaft, ring, strut }, first, scene) {
	block(-2.6, 3, 1.95, 23, 16, 3, dark);
	const start = first();
	profile(panel(0, 0, 27, 14, 2), -2.6, -3, 0, 5.5, green);
	for (const x of [-9.15, 3.95]) {
		shaft(x, 2.9, 0, 5.9, 0.7, dark);
		ring(x, 3.1, 0, 5.9, 0.65, 0x84eca2, 'z');
		for (let i = 0; i < 4; i++) {
			const a = tau * i / 4, u = Math.cos(a), v = Math.sin(a);
			strut([x + u, 3.5, v], [x + 4 * u + v, 3.5, 4 * v - u], 0.87, pewter, 8, 1.25);
		}
		shaft(x, 3.9, 0, 1.8, 2, ivory);
	}
	lean(scene, start, -0.58, 2, 11);
}

// A stamped copper token slides into a split coin guide.
function coin({ block, profile, ring, shaft }, first, scene) {
	const start = first();
	const blank = new T.Shape();
	blank.absarc(0, 0, 11.6, 0, tau, false);
	blank.holes.push(panel(0, 0, 7.8, 7.8, 0.8));
	profile(blank, -3, -1.7, 0, 3.4, 0xf17e28);
	ring(-3, 1.7, 0, 10.7, 1.15, gold, 'z');
	for (let i = 0; i < 16; i++) {
		const angle = i * tau / 16;
		shaft(-3 + Math.cos(angle) * 8, 1.91, Math.sin(angle) * 8, 0.83, 0.55, gold);
	}
	lean(scene, start, -0.46, 2.5, 12.4);
	for (const z of [2.5, 10.5]) {
		block(-3, z, 1.95, 22, 3.5, 4.3, iron);
		block(-3, z, 6.25, 22.4, 3.5, 1.2, nickel);
	}
	for (const x of [-11, 5]) shaft(x, 12.2, 4.1, 1.3, 1.2, copper);
}

// A captive screw and top jaw clamp a permanent rail to the switchbox.
function clamp({ block, shaft, post, hex, profile }) {
	block(-3, 0, 1.95, 20, 21, 2.4, green);
	for (const x of [-10, 4]) for (const z of [-8, 8]) hex(x, z, 4.35, 2.4, 1.8, ivory);
	// Mill a C-shaped casting with a flat lip to take the bolt load.
	const jaw = new T.Shape();
	jaw.moveTo(8, 0);
	jaw.lineTo(-8, 0);
	jaw.quadraticCurveTo(-14, 0, -14, 6);
	jaw.lineTo(-14, 12);
	jaw.quadraticCurveTo(-14, 18, -8, 18);
	jaw.lineTo(8, 18);
	jaw.lineTo(8, 13.8);
	jaw.lineTo(-7, 13.8);
	jaw.lineTo(-7, 4);
	jaw.lineTo(8, 4);
	jaw.closePath();
	profile(jaw, 0, -2.5, 4.35, 7, nickel);
	profile(jaw, 0, 4.7, 4.35, 1.3, ivory);
	block(0.5, 0, 8.55, 10, 11, 1.5, dark);
	post(4, 4, 10.05, 3.6, 1.5, copper);
	post(4, 4, 11.55, 1.95, 17, gold);
	shaft(4, 4, 27, 1.6, 12, ivory);
	for (const z of [-2, 10]) shaft(4, z, 27, 2.4, 3.2, green);
	for (const y of [8, 18.8]) shaft(-10.1, 6.25, y, 1.4, 0.8, dark);
}

function lock({ post, ring, block, box }, on, first, scene) {
	const z = -2;
	post(-2, z, 1.95, 8.35, 4.2, dark);
	post(-2, z, 6.15, 7.85, 1.5, nickel);
	ring(-2, z, 7.65, 7.2, 0.93, on ? 0x76dfb8 : pewter);
	post(-2, z, 7.65, 5.3, 0.68, on ? green : iron);
	if (on) {
		box(-2, z, 8.33, 2.8, 8, 0.5, lamp(0x76f1c0));
		block(-2, z, 8.5, 3, 5.3, 6.8, gold);
		ring(-2, z, 18.8, 6.1, 2, gold, 'x');
	} else {
		block(-2, z, 8.33, 8, 2.8, 0.5, dark);
		// Unfitted key rests lengthways in the front cradle, teeth down.
		block(-3, 9, 1.95, 22, 5, 1.4, pewter);
		block(4, 10, 3.35, 11, 4, 1.8, dark);
		const start = first();
		ring(-7, 0, 0, 5.5, 1.9, gold, 'z');
		block(4.4, 0, -1.5, 13.6, 3, 3.4, gold);
		for (const x of [3.5, 9.5]) block(x, 0, -6, 3, 3, 4.5, gold);
		lean(scene, start, -0.44, 8.4, 10.5);
	}
}

// A pair of ceramic contacts slide to opposite ends of the distributor
// or park together. Each stop has its own brass contact and rail shoe.
function distributor({ block, shaft, post }, spread) {
	block(-2.5, 0, 1.95, 18, 23, 3, blue);
	block(-2.5, 0, 4.95, 15, 22, 1, dark);
	for (const x of [-7.5, 2.5]) {
		shaft(x, 0, 6.2, 1.25, 21.5, nickel);
		for (const z of [-9, 9]) post(x, z, 7.5, 1.6, 1.4, gold);
	}
	for (const z of spread ? [-7, 7] : [2, 7.8]) {
		block(-2.5, z, 7.6, 14.2, 5.2, 3.6, spread ? green : copper);
		block(-2.5, z, 11.2, 13.8, 4.6, 1.9, ivory);
		post(-2.5, z, 13.1, 1.94, 0.8, spread ? 0x26dfb8 : blue);
	}
}

// The governor is an analog instrument with a physical stop. The lever
// changes the policy, not the number of workers currently on the racks.
function governor({ post, strut, block }, automatic) {
	post(-3, 0, 1.95, 11, 6, green);
	post(-3, 0, 7.95, 10.7, 2.1, nickel);
	post(-3, 0, 10.05, 9.6, 1.5, dark);
	for (let i = 0; i < 7; i++) {
		const a = Math.PI * (0.84 + i * 0.22);
		post(-3 + 7.4 * Math.cos(a), 7.4 * Math.sin(a), 11.55, 1.24, 1.1, i > 4 ? 0x60edc8 : ivory);
	}
	strut([-3, 0, 13.3], automatic ? [3.6, -4, 13.3] : [-10.1, 3, 13.3], 1.35, automatic ? 0x57ebb4 : gold);
	post(-3, 0, 11.55, 2.5, 3.4, copper);
	block(-3, 7.6, 11.55, 6, 2.2, 1.7, automatic ? 0x57ebb4 : iron);
}

// A throw-over switch with a porcelain handle. A disconnected output
// lifts the amber dog between the contacts. The handle can still move.
function transfer({ plate, block, post, shaft, strut }, on, blocked) {
	plate(33.6, -4, dark, 1.4);
	plate(33, -2.6, pewter, 2.5);
	plate(32, -0.1, nickel, 2.3);
	plate(29, 2.2, iron, .7);
	for (const x of [-10, 10]) {
		const live = on === (x > 0);
		block(x, 0, 2.9, 8, 18, 1.7, dark);
		for (const z of [-6, 6]) {
			block(x, z, 4.6, 7.5, 4.5, 1.8, copper);
			block(x, z, 6.4, 5.2, 3.8, 2.4, live ? lamp(blocked ? 0xff952e : 0x64ebbf) : nickel);
		}
		for (const z of [-12, 12]) post(x, z, 2.9, 1.55, .7, ivory);
	}
	block(0, 0, 2.9, 9, 16, 4, green);
	shaft(0, 0, 7, 3, 18, nickel, false);
	const x = on ? 9 : -9;
	for (const z of [-4, 4]) strut([0, z, 7], [x, z, 16], 1.75, copper);
	shaft(x, 0, 16, 3.5, 16, ivory, false);
	if (blocked) {
		block(0, -11, 3, 6, 3, 12, dark);
		block(0, -11, 15, 9, 4, 4, lamp(0xff982a));
	}
}

export function switchFrame(control, on, blocked, reverse = false) {
	return releaseFrame((m, first, _, scene) => {
		const start = first();
		if (control === 'transfer') transfer(m, on, blocked);
		else housing(m, on, blocked);
		if (control === 'hardware') on ? gpu(m, first, scene) : cpu(m);
		if (control === 'purchase') on ? clamp(m) : coin(m, first, scene);
		if (control === 'toleration') lock(m, on, first, scene);
		if (control === 'spread') distributor(m, on);
		if (control === 'autoscale') governor(m, on);
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 48, 44, 24, 27, 6).data;
}
