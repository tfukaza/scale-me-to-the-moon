// A sliding crosshead above a recessed inspection bed. The badge and
// casting sit behind the slip. The near jaw and its latch occlude it.
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, lamp, mint, ice } from './mechanics.js';
import { corners, polygon, paper } from './network-works.js';

const jade = 0x36875f, pine = 0x204e41, black = 0x111f2b;
const brass = 0xbd8a62;
function casework(m) {
	m.plate(91, 0, black, 3.5);
	m.plate(90, 3.5, pewter, 2);
	m.plate(87, 5.5, iron, 11);
	m.plate(88, 16.5, pine, 2.5);
	m.plate(86, 19, nickel, 1);
	m.plate(82, 20, dark, 2);
	// Counterweighted NGINX valve, clear of the table on both sides.
	m.block(0, -21, 22, 68, 33, 12, pine);
	m.block(0, -21, 34, 69, 34, 2, nickel);
	for (const side of [-1, 1]) {
		const x = side * 29;
		m.post(x, -22, 36, 6.6, 24, jade);
		m.post(x, -22, 60, 6.9, 2, nickel);
		m.post(x, -22, 62, 3.2, 12, iron);
		m.post(x, -22, 74, 4.3, 2, pewter);
		m.tube([[x, -14, 51], [x + 6 * side, -11, 51], [x + 6 * side, -9, 34],
			[x, 0, 27]], 1.7, brass);
	}
	for (const [r,z,d,color] of [[29,-32,20.2,iron],[29.5,-12,2,pine],[27.5,-10,2,nickel],[26,-8,2,jade]]) {
		m.profile(polygon(corners(6, r)), 0, z, 59, d, color);
	}
	for (const x of [-10, 10]) m.block(x, -5, 46, 5, 3, 26, paper);
	m.profile(polygon([[-11,13],[-7,13],[11,-9],[11,-13],[7,-13],[-11,9]]), 0, -3.3, 59, 1.5, paper);
	// Both ends have an internal well. Their shutters expose the same
	// shallow carrier used on Node.js. The guides close over the shoe.
	m.block(0, 20, 22, 82, 35, 2.5, black);
	for (let x = -24; x <= 24; x += 6)
		m.block(x, 20, 24.5, 4.5, 25, 1.6, pewter);
	m.block(0, 4, 24.5, 81, 4, 6, iron);
	m.block(0, 4, 30.5, 80, 3.8, 1.2, nickel);
	for (const x of [-34, 34]) {
		m.block(x, 20, 24.5, 12, 25, 2, dark);
		for (const z of [10, 30]) m.block(x, z, 26.5, 11, 1, 0.8, nickel);
	}
}
function latch(m, opening) {
	// A high bypass is visibly clear. The closed stop bounces and
	// sends the same receipt back down its own rollers.
	const z = 7 + 24 * (1 - opening);
	m.block(1, 4, 30.6, 10, 8, 10, pine);
	m.block(1, 4, 40.6, 11, 9, 1, nickel);
	m.block(1, (z + 6) / 2, 37, 4.5, z - 3, 2.5, pewter);
	m.block(1, z, 27, 5, 5, 13, iron);
	m.block(1, z, 40, 6, 6, 2.6, opening > 0.3 ? nickel : brass);
	m.box(1, z, 42.6, 3.2, 3, 1, lamp(opening > 0.3 ? mint : 0xff9c73));
	m.block(1, z + 0.5, 29, 2.4, 5.2, 9, nickel);
}
function front(m, state) {
	m.block(0, 37, 22, 80, 6, 9, iron);
	m.block(0, 37, 31, 78, 5, 1.3, nickel);
	m.block(0, 40.6, 23.5, 70, 2.2, 5.3, pine);
	for (const x of [-34, 34]) {
		m.block(x, 37, 23, 9, 7, 11, jade);
		m.shaft(x, 41, 27.6, 1.7, 1.8, nickel);
	}
	for (const [i, color] of [0xff7863, mint, ice].entries())
		m.box((i - 1) * 14, 42, 25, 10, 1, 2.4, state === i + 1 ? lamp(color) : dark);
}
export function gateFrame(layer, pose, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (layer === 'case') casework(m);
		else if (layer === 'front') front(m, pose);
		else latch(m, pose / 8);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
