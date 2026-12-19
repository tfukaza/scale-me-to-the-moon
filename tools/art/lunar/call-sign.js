import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

// Numeral tubes and a semaphore show the last receipt. A separate relay
// pulls up to its contacts while a request is on the wire.
const numerals = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
const enamel = 0x315a60, brass = 0xcd854b;
const flags = [0x465559, 0xffbf62, 0x74ceff, 0x80ffd2, 0xff5b44];

export function callSign(left, right, signal, pull, reverse) {
	return releaseFrame(({ block, box, post, shaft }, next, _move, scene) => {
		const start = next();
		const z = -25;
		// Bolt both legs along the rear row of the two-tile dock.
		block(0, z, 1.5, 59, 14, 3.2, iron);
		block(0, z, 4.7, 58, 13, 1.2, pewter);
		for (const x of [-24, 24]) {
			block(x, z, 6, 10.25, 11, 8.5, iron);
			block(x, z, 14, 5, 7, 40, nickel);
			for (const h of [22, 42]) block(x, z, h + 0.45, 7, 9.5, 3.75, enamel);
		}
		block(0, z, 50, 80, 19, 40, iron);
		block(0, z, 53, 82, 21, 35, enamel);
		block(0, z, 88, 79, 22, 3, nickel);
		for (let i = -2; i <= 2; i++) block(41, z, 69 + i * 5, 2, 13, 2.5, dark);
		for (const x of [-34, 34]) post(x, z - 1, 91.2, 2, 2.2, iron);
		block(-9, z + 11, 53.5, 59, 2, 34, pewter);
		for (const [x, digit] of [[-23, left], [5, right]]) {
			block(x, z + 12, 55, 26, 2, 31, dark);
			box(x, z + 13.1, 56, 23.5, 0.7, 29, lamp(0x271f26));
			const bits = numerals[digit] ?? 0;
			const tube = (i, dx, y, w, h) => {
				const color = bits & (1 << i) ? 0xffda88 : 0x493035;
				box(x + dx, z + 14, y, w, 0.7, h, lamp(color));
			};
			for (const [i, y] of [[0, 79.4], [6, 68.9], [3, 58.4]]) tube(i, 0, y, 12.4, 3.7);
			for (const [i, dx, y] of [[1, 7.3, 72], [2, 7.3, 61.5], [4, -7.3, 61.5], [5, -7.3, 72]]) tube(i, dx, y, 4, 7);
			for (const side of [-1, 1]) box(x + side * 10, z + 14, 82, 2, 0.7, 1.8, pewter);
		}
		const panel = 29.5;
		block(panel, z + 10.6, 52, 19, 4.3, 35, iron);
		block(panel, z + 13.2, 72, 16.5, 1.7, 14.5, brass);
		block(panel, z + 14.3, 73.3, 14.5, 1.1, 12, dark);
		const flag = lamp(flags[signal]);
		function mark(x, y, width, angle, depth = 16) {
			box(panel + x, z + depth, y - 1.3, width, 0.8, 2.6, flag).rotation.z = angle;
		}
		if (!signal) mark(0, 79, 4, 0);
		else if (signal === 1) shaft(panel, z + 15.5, 79.3, 2.7, 1.8, brass).material = flag;
		else if (signal === 2) {
			mark(0, 81.8, 7.2, -0.73);
			mark(0, 77.2, 7.2, 0.73, 16.1);
		} else if (signal === 3) {
			mark(-3.1, 77.1, 5.6, -0.78);
			mark(1.15, 79.4, 10.1, 0.83, 16.1);
		} else {
			mark(0, 79.1, 11.7, -0.76);
			mark(0, 79.1, 11.7, 0.76, 16.1);
		}
		// The crosshead slides between two exposed guide rods. Its bright
		// contacts and the answer above can be read independently.
		block(panel, z + 13.7, 49.3, 17.4, 2.6, 19.5, dark);
		for (const x of [-6.4, 6.4]) {
			post(panel + x, z + 15.4, 52.4, 0.9, 14.6, nickel);
			block(panel + x, z + 15.3, 67.1, 3.1, 2.9, 1.1, brass);
		}
		const stroke = 52.2 + pull * 12.8;
		box(panel, z + 16.2, stroke, 14, 1.2, 2.6, nickel);
		box(panel, z + 17.1, stroke + 0.05, 8, 0.95, 2.15, pull ? lamp(0xb9e8f1) : iron);
		// Keep the sign beside the lift, clear of its raised ticket.
		for (let i = start; i < next(); i++) {
			const mesh = scene.children[i];
			mesh.position.x += 4;
			mesh.renderOrder = reverse ? next() - i : i;
		}
	}, 160, 150, 80, 122, 6).data;
}
