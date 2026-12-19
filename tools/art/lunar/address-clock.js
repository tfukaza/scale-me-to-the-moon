import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, ivory, lamp } from './mechanics.js';

// Printed destinations share a single perforated character cell. The full
// address (including any ambiguous first letter) stays on the crew label.
export const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const type = [
	[14,17,17,31,17,17,17], [30,17,17,30,17,17,30], [15,16,16,16,16,16,15],
	[30,17,17,17,17,17,30], [31,16,16,30,16,16,31], [31,16,16,30,16,16,16],
	[15,16,16,23,17,17,15], [17,17,17,31,17,17,17], [31,4,4,4,4,4,31],
	[7,2,2,2,2,18,12], [17,18,20,24,20,18,17], [16,16,16,16,16,16,31],
	[17,27,21,21,17,17,17], [17,25,25,21,19,19,17], [14,17,17,17,17,17,14],
	[30,17,17,30,16,16,16], [14,17,17,17,21,18,13], [30,17,17,30,20,18,17],
	[15,16,16,14,1,1,30], [31,4,4,4,4,4,4], [17,17,17,17,17,17,14],
	[17,17,17,17,17,10,4], [17,17,17,21,21,21,10], [17,17,10,4,10,17,17],
	[17,17,10,4,4,4,4], [31,1,2,4,8,16,31],
	[14,17,19,21,25,17,14], [4,12,4,4,4,4,14], [14,17,1,2,4,8,31],
	[30,1,1,14,1,1,30], [2,6,10,18,31,2,2], [31,16,16,30,1,1,30],
	[14,16,16,30,17,17,14], [31,1,2,4,8,8,8], [14,17,17,14,17,17,14],
	[14,17,17,15,1,1,14],
];

export function addressClock(letter, life, blocked, reverse) {
	return releaseFrame(({ block, box, shaft, post }, first, _move, scene) => {
		const start = first();
		const paint = 0x834342;
		const z = -41, h = 73;
		for (const x of [-29, 29]) {
			block(x, z, 9, 9, 13, 9, iron);
			block(x, z, 17, 4, 6, 41, pewter);
			for (const height of [21, 46]) block(x, z, height, 6, 8, 3, paint);
		}
		block(0, z, h - 21, 77, 13, 40.6, iron);
		block(0, z, h - 19, 79, 14, 37, paint);
		block(0, z, h + 18, 78, 16, 2, nickel);
		block(0, z + 7, h - 17, 74, 2, 33, dark);
		for (let i = -3; i <= 3; i++) block(40, z, h + i * 4, 1.5, 9, 2, iron);
		for (const x of [-35, 35]) post(x, z, h + 19.6, 1.8, 1.8, dark);
		// Destination and shutter are on the left of the hydraulic clock.
		block(-18, z + 9, h - 16, 30, 2, 31, nickel);
		if (letter) {
			box(-18, z + 10.4, h - 15, 27, 1, 29, lamp(ivory));
			const rows = type[keys.indexOf(letter)] ?? [0,0,0,31,0,0,0];
			for (let r = 0; r < rows.length; r++) for (let i = 0; i < 5; i++)
				if (rows[r] & (16 >> i)) box(-18 + (i - 2) * 4, z + 11.2, h + 8.5 - r * 3.6, 4, 0.7, 3.6, lamp(dark));
		} else {
			for (let r = -3; r <= 3; r++) block(-18, z + 10.5, h + r * 4 - 2, 27, 2, 3.8, iron);
		}
		shaft(16, z + 9, h, 15.6, 5, nickel);
		shaft(16, z + 12, h, 13.9, 2, dark);
		for (let i = -4; i <= 4; i++) {
			const a = i * 0.54;
			box(16 + 11 * Math.sin(a), z + 13.6, h - 1 + 11 * Math.cos(a), 1.7, 1, 2,
				lamp(i === -4 ? 0xff765b : ivory));
		}
		if (life >= 0) {
			const a = 4.32 * (life - 0.5);
			const hand = box(16, z + 14.8, h, 3.5, 1, 11, lamp(0x94fbd7));
			hand.rotation.z = -a;
			hand.position.x += 5.5 * Math.sin(a);
			hand.position.y = h + 5.5 * Math.cos(a);
		}
		shaft(16, z + 15, h, 2.8, 2, 0xdf8d56);
		block(16, z, h + 20, 22, 9, 2, iron);
		box(16, z, h + 22, 19, 7, 4.5, lamp(blocked ? 0xff4f39 : life >= 0 ? 0x86e1cb : 0x41525e));
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 160, 150, 80, 122, 6).data;
}
