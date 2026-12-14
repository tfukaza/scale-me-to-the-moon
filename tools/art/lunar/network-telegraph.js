import * as T from 'three';
import { dark, iron, pewter, nickel, panel, lamp, mint } from './mechanics.js';
import { air, paper, copper, hatch, gearbox, vent } from './network-works.js';

// A portable command terminal. The keybank drives a return carriage on
// polished rails, with a bright block cursor following the typing position.
export function terminal(m, d) {
	const { block, profile, casting, shaft, box, smallScrew } = m;
	const green = 0x5e897f, linen = 0xdad2b3;
	m.skid(green);
	casting(-31, -29, 12, 62, 12, 56, 3, green);
	casting(-29, -26, 23, 58, 38, 29, 5, linen);
	hatch(m, d, 29, -12, 44, 24, 22, linen, true);
	block(0, -11, 61, 45, 12, 0.7, iron);
	for (let i = -7; i <= 7; i++) block(i * 2.84, -11, 61.7, 1.5, 12, 0.6, linen);
	// Open up the rounded bezel to leave the phosphor face well inside.
	const frame = panel(0, 0, 58, 39, 5);
	frame.holes.push(panel(-3, 0, 45, 30, 4));
	profile(frame, 0, 3 + d.gap, 43, 5.5, linen);
	profile(panel(-3, 0, 46, 31, 4), 0, 3.1, 43, 1, dark);
	profile(panel(-3, 0, 42, 27, 4), 0, 4, 43, 0.9, 0x17443f);
	for (const y of [29, 57]) smallScrew(24, 8.7 + d.gap, y);
	for (let i = 0; i < 5; i++)
		block(24, 8.7 + d.gap, 36 + i * 2.7, 5.6, 0.4, 1, pewter);
	for (const s of [-1, 1]) box(-15, 5, 41 + s * 2.7, 9, 0.5, 2.5, lamp(mint)).rotation.z = -s * 0.65;
	const travel = d.active ? 19 * d.lift : 0;
	for (let i = 0; i < 4; i++) {
		if (i * 5 + 2 < travel) box(-8 + i * 5, 5, 40, 3, 0.56, 4 + (i % 2) * 3, lamp(air));
	}
	box(-8 + travel, 5, 37, 5.2, 0.65, 1.7, d.active || d.lift < 0.09 ? lamp(mint) : pewter);
	// Each key is stemmed and can sink to the level of the guide plate.
	block(0, 19, 24, 52, 16, 0.65, dark);
	for (let i = -4; i <= 4; i++) for (let j = 0; j < 3; j++) {
		const x = i * 5.2 + j * 0.7, z = 14.5 + j * 4.4;
		const depress = d.active && d.frame === (i + 6 + j * 2) % 6 ? 1.9 : 0;
		m.post(x, z, 24, 1.38, 2.8 - depress, pewter);
		m.post(x, z, 26.5 - depress, 1.96, 0.8, j === 2 && Math.abs(i) === 4 ? green : linen);
	}
	const roll = 12 - travel;
	shaft(0, 28, 19, 1, 54, nickel, true);
	for (const x of [-26, 26]) m.block(x, 27, 16, 3, 4, 6, iron);
	m.casting(roll - 5, 26, 14.5, 10, 8.5, 6, 2, copper);
	block(roll, 32, 16, 4.3, 0.4, 5, paper);
	for (const x of [-24, 24]) {
		m.block(x, -19, 60, 4, 4, 5, iron);
		m.shaft(x, -19, 65, 2, 4, pewter, true);
	}
	shaft(0, -19, 65, 1.6, 48, iron, true);
	return vent(m, 22, -6, 61, 4.3, green);
}

// Duplex pneumatic exchange. Each horn is a rounded message bubble with
// a tapered neck. Incoming pressure lifts one bell and lowers the other.
export function chat(m, d) {
	const { block, post, ring, tube, profile } = m;
	const plum = 0x85587f, lilac = 0xc383a6, turquoise = 0x5baba1;
	m.skid(plum);
	gearbox(m, d, plum, 28);
	for (const s of [-1, 1]) {
		const x = s * 6, z = -13 * s, h = 59 + s * (7 + 6.6 * d.sweep);
		const enamel = s > 0 ? lilac : turquoise;
		for (const dx of [-10, 10]) {
			post(x + dx, z, 28, 5, 5, iron);
			post(x + dx, z, 33, 3.8, h - 40, nickel);
			ring(x + dx, z, 33, 4.25, 0.75, copper);
			ring(x + dx, z, h - 9, 4.45, 1, plum);
			m.spring(x + dx, z, 34, 4.1, h - 44, 4, 0.68, pewter);
		}
		const shape = new T.Shape();
		shape.moveTo(-12, -11);
		shape.quadraticCurveTo(-20, -11, -20, -3);
		shape.lineTo(-20, 4);
		shape.quadraticCurveTo(-20, 12, -12, 12);
		shape.lineTo(12, 12);
		shape.quadraticCurveTo(20, 12, 20, 4);
		shape.lineTo(20, -3);
		shape.quadraticCurveTo(20, -11, 12, -11);
		shape.lineTo(s * 5 + 4, -11);
		shape.lineTo(s * 9, -17);
		shape.lineTo(s * 5 - 4, -11);
		shape.closePath();
		profile(shape, x, z - 7, h, 13, enamel);
		profile(shape, x, z + 6, h, 0.8, iron);
		profile(shape, x, z + 6.8 + d.gap, h, 1.45, enamel);
		const face = z + 8.3 + d.gap;
		for (const i of [-1, 0, 1]) {
			m.shaft(x + i * 9, face, h, 3.52, 0.7, iron);
			m.shaft(x + i * 9, face + 0.55, h, 2.94, 1.3, paper);
			m.box(x + i * 9, face + 1.28, h - 1.5, 3.1, 0.4, 3,
				d.active && d.sweep * s > 0 && i <= d.slot - 1 ? lamp(mint) : nickel);
		}
		for (const dx of [-15, 15]) m.smallScrew(x + dx, face, h);
		const right = x + 19;
		m.shaft(right, z, h, 4, 4, pewter, true);
		tube([[right, z, h], [right + 5, z, h], [right + 7, z, h - 5], [right + 7, z, 31],
			[right + 5, z, 28]], 1.22, copper);
		block(right + 4, z, 28, 5.6, 6, 4, pewter);
	}
	return vent(m, 23, 15, 28, 12, plum);
}
