// A double-throw switch bolts to the right-hand rim of the Node.js foundation.
// The port pistons rise only in the final half of the lever throw.
import { nodeLoop } from './guestbook.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
const green = 0x337858,
	bronze = 0xd4934d;
function saddle({ block, shaft, post }, x) {
	const z = 39;
	block(x, z, -2, 19, 16, 3, iron);
	block(x, z, 1, 20, 17, 10, green);
	block(x, z, 11, 20, 17, 2, nickel);
	block(x, z, 13, 18, 15, 1, dark);
	for (const d of [-8, 8]) {
		block(x + d, z, 13, 2, 16, 4, pewter);
		block(x + d, z, 17, 2, 16, 1, bronze);
		post(x + d, z + 7, -2, 1.3, 14, pewter);
	}
	for (const n of [-5, 0, 5]) shaft(x + n, z, 14, 1.5, 13, n === 0 ? nickel : pewter);
	block(x, z + 8.2, 3, 13, 1, 6, dark);
	for (let i = -2; i <= 2; i++) block(x + i * 2.5, z + 8.8, 3, 1, 0.7, 6, pewter);
}
const letters = [
	['01110', '10001', '10001', '11111', '10001', '10001'],
	['11110', '10001', '11110', '10001', '10001', '11110'],
];
function valve(m, k, lift) {
	const { block, post, shaft, ring, box } = m;
	const z = k ? 20 : -28;
	const tint = k ? 0xdf783b : 0x46a4cc;
	const light = lamp(k ? 0xffb663 : 0xa1ecff);
	block(42, z, -3, 17, 19, 3, dark);
	block(42, z, 0, 16, 18, 15, green);
	block(42, z, 15, 17, 19, 2, pewter);
	shaft(50, z, 7, 7, 4, iron, true);
	ring(52, z, 7, 5.8, 1.2, nickel, 'x');
	shaft(52, z, 7, 4.5, 1.2, dark, true);
	shaft(53, z, 7, 2.6, 1.2, lift > 0.2 ? 0xffd47b : tint, true);
	post(42, z, 17, 7, 2, iron);
	post(42, z, 19, 4, 4 + lift * 16, nickel);
	const y = 22 + lift * 16;
	post(42, z, y, 7, 2, tint);
	post(42, z, y + 2, 6, 3, iron);
	box(42, z, y + 5, 11, 7, 4, lift > 0.2 ? light : iron);
	post(42, z, y + 9, 7, 2, tint);
	post(42, z, y + 11, 5, 2, iron);
	box(42, z, y + 13, 6, 6, 4, lift > 0.2 ? light : pewter);
	// Cast the letters onto the angled faces of the two port pistons.
	const angle = Math.PI / 4;
	function plate(u, d, h, w, depth, height, paint) {
		const panel = box(42 + (u + d) * Math.SQRT1_2, z + (d - u) * Math.SQRT1_2, y + h, w, depth, height, paint);
		panel.rotation.y = angle;
	}
	plate(0, 5, -3, 16, 5, 17, nickel);
	plate(0, 7.7, -2, 15, 1.2, 15, tint);
	plate(0, 8.5, -1, 13, 0.7, 13, lamp(0x132c3a));
	letters[k].forEach((line, row) =>
		[...line].forEach((bit, col) => {
			if (bit === '1') plate((col - 2) * 1.9, 9, 9 - row * 1.9, 2, 0.5, 2, lift > 0.2 ? lamp(0xfff5ce) : light);
		}),
	);
}
function lever(m, t) {
	const { block, shaft, post, strut, boss, ring } = m;
	block(42, 0, -3, 15, 39, 4, iron);
	block(42, 0, 1, 16, 38, 6, green);
	block(42, 0, 7, 14, 38, 2, nickel);
	for (const z of [-14, 14]) post(42, z, 9, 2, 1, bronze);
	block(42, 0, 9, 12, 16, 15, green);
	shaft(42, 0, 24, 9, 13, iron, true);
	ring(49, 0, 24, 7, 1.2, pewter, 'x');
	const theta = t * 1.17;
	function point(r) {
		return [53, Math.sin(theta) * r, 24 + Math.cos(theta) * r];
	}
	strut(point(-8), point(21), 3, bronze);
	strut(point(9), point(14), 3.4, nickel);
	const [x, z, y] = point(21);
	shaft(x, z, y, 5.4, 6, iron, true);
	shaft(x + 3, z, y, 4.3, 2, 0xf5984d, true);
	shaft(x + 4, z, y, 2.7, 1, 0xffe6aa, true);
	boss(52, 0, 24, 5, true);
}
export function bakeSwitch(pose, scale) {
	const t = (pose - 8) / 8;
	return releaseFrame(
		(m) => {
			saddle(m, 0);
			saddle(m, 39);
			valve(m, 0, Math.max(0, -t * 2 - 1));
			valve(m, 1, Math.max(0, t * 2 - 1));
			lever(m, t);
		},
		112,
		116,
		48,
		60,
		scale,
	).data;
}

// A read carries a paper docket on the same elevator as the loaded write.
// Clip the flat layers against the well and rotate around its spindle in 3D.
export function bakeRead(phase, scale) {
	return releaseFrame(
		(m) => {
			function slip(x, z, y, _kind, _size, _tip, floor, yaw) {
				function layer(u, v, h, w, d, thickness, color, angle = 0) {
					const bottom = Math.max(y + h, floor);
					const height = y + h + thickness - bottom;
					if (height <= 0) return;
					const mesh = m.box(
						x + u * Math.cos(yaw) + v * Math.sin(yaw),
						z + v * Math.cos(yaw) - u * Math.sin(yaw),
						bottom,
						w,
						d,
						height,
						color,
					);
					mesh.rotation.y = yaw + angle;
				}
				layer(0, 0, 0, 12.6, 9.8, 1.3, 0x4b6372);
				layer(0, 0, 1.3, 11.6, 8.9, 1.5, 0xd5bb90);
				layer(0, 0, 2.8, 11.8, 9, 0.6, lamp(0xfff8da));
				for (const sign of [-1, 1]) layer(2.65 * sign, -1.5, 3.4, 6.6, 1, 0.15, lamp(0x37495d), sign * 0.57);
				layer(0, 0.3, 3.6, 2.6, 2.6, 0.3, lamp(0x238fa8));
			}
			nodeLoop({ ...m, crate: slip }, phase);
		},
		136,
		132,
		68,
		100,
		scale,
	).data;
}
