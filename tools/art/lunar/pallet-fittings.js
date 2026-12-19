// The low, near ledge of each cutaway is a 31-unit accessory rail.
// Its surface is at h=18.1. Keep raised parts outside the throat.
import { releaseFrame } from './models.js';
import { atAxis } from './pallet-cutaway.js';
import { lamp } from './mechanics.js';

const steel = 0x778489,
	graphite = 0x23303c,
	nickel = 0xc5ccc3,
	green = 0x377751;
const live = lamp(0x98f0d2);
function cassette({ box, post, shaft }, face) {
	if (face === 30) {
		// A sealed blank on a non-editable lower deck, in place of the plus.
		box(0, 0, 4.2, 30, 30, 1.3, graphite);
		box(0, 0, 5.5, 29, 29, 0.7, steel);
		for (let i = -2; i <= 2; i++) box(0, i * 5, 6.2, 23, 3, 0.7, graphite);
		return;
	}
	box(0, 23, 18.1, 30, 7, 2, steel);
	box(0, 23.6, 20.1, 29, 7.8, 1.6, graphite);
	if (face < 16) {
		// Four independent physical stops for the four stamp families.
		for (let i = 0; i < 4; i++) {
			const x = 6.9 * (i - 1.5);
			const set = face & (1 << i);
			const depth = set ? 5.2 : 1.3;
			box(x, 23.45, 21.7, 5.3, 6, depth, set ? green : steel);
			box(x, 23.45, 21.7 + depth, 5.6, 6.7, 1.4, set ? live : 0x4c595d);
		}
	} else if (face < 23) {
		// The master remains in the side pocket while the heads copy onto the tray.
		const phase = face - 16;
		const lift = [0, 1, 3, 5, 4, 2, 0][phase];
		for (const s of [-1, 1]) {
			box(11 * s, 23.6, 21.7, 4.6, 8, 8, green);
			box(11 * s, 23.6, 29.7, 5.4, 8.5, 1, nickel);
		}
		for (let i = 0; i < 3; i++) box(0, 23.5, 21.7 + 2.3 * i, 16.8, 6.5, 1.5, steel);
		box(0, 23.5, 28.3, 16.4, 6.5, 1 + lift, green);
		box(0, 23.5, 29.3 + lift, 16.5, 7, 1.4, lift >= 3 ? live : nickel);
		box(0, 23.5, 30.7 + lift, 4.2, 7, 0.7, green);
	} else {
		// A paired feeder is present when the Assembler can receive matches.
		const gap = [8, 7, 5, 3.2, 4, 6, 8][face - 23];
		shaft(0, 23, 24, 1.7, 27, nickel, true);
		for (const s of [-1, 1]) {
			box(s * gap, 23.5, 21.7, 6, 7, 6, 0x986b94);
			box(s * gap, 23.5, 27.7, 5.9, 6, 1.4, gap < 4 ? live : nickel);
			post(s * gap, 23.5, 29.1, 1.8, 1, graphite);
		}
	}
}
export function fittingFrame(index, axisZ, reverse) {
	return releaseFrame(
		(m, first, move, scene) => {
			const from = first();
			cassette(atAxis(m, axisZ), index);
			for (let i = from; i < scene.children.length; i++)
				scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
		},
		72,
		56,
		36,
		32,
		6,
	).data;
}

// Indexed at the roller plane. Two shutters retract under the casting,
// then the moving shoe grips the tray between its front and rear jaws.
export function hoist({ box, post }, pose) {
	const ink = 0x101922;
	if (pose <= 6) {
		const gap = pose * 1.5;
		box(0, 0, -1, 20, 20, 0.9, ink);
		for (const side of [-1, 1]) {
			const edge = side * 9.5;
			box(0, edge, -0.1, 20, 1, 0.8, steel);
			box(edge, 0, -0.1, 1, 18, 0.8, nickel);
			if (gap < 9) {
				const span = 9 - gap;
				box(side * (gap + span / 2), 0, 0, span, 17, 0.7, graphite);
				box(side * (gap + 0.65), 0, 0.7, 1.1, 15, 0.6, steel);
			}
			// The near wall can hide a rear fiber plug. An illuminated
			// keeper rises on the far guide as the hatch unlocks.
			const lift = Math.min(2, pose);
			box(side * 5.6, -11, 0.7, 8, 3.5, 2.4 + lift, graphite);
			box(side * 5.6, -11, 3.1 + lift, 7, 3.2, 1.6, live);
		}
		return;
	}
	const front = pose >= 10;
	const jaw = pose - (front ? 10 : 7);
	const v = (front ? 1 : -1) * (10.5 - 0.7 * jaw);
	if (!front) {
		box(0, 0, -2.3, 17, 17, 1.6, ink);
		box(0, 0, -0.7, 17, 17, 0.7, steel);
	}
	box(0, v, -1, 15, 2, 2.8, graphite);
	for (const side of [-1, 1]) {
		box(side * 5, v, 1.8, 4.6, 2.5, 1.5 + jaw, 0xd59954);
		post(side * 5, v, 3.3 + jaw, 1.1, 0.6, nickel);
	}
	box(0, v, 1.8, 4, 2, 1, jaw === 2 ? live : steel);
}

export function hoistFrame(pose, axisZ, reverse) {
	return releaseFrame((m, first, move, scene) => {
		const start = first();
		hoist(atAxis(m, axisZ), pose);
		for (let i = start; i < scene.children.length; i++)
			scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
	}, 36, 36, 18, 18, 6).data;
}
