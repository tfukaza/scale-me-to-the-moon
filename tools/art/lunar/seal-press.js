import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, ivory, lamp, panel, ease, tau } from './mechanics.js';

const plum = 0x714587, violet = 0x955cb0, ink = 0x452d58;
const carbon = 0x101923, leather = 0x764936;
const dieX = 9, paperZ = 29, paperTop = 25;
const bay = 24 * Math.SQRT2;

// Three tile plinth. The admission shoe is at (-1, +1) tiles. Its
// half-tile pitch and the actual waiting carriers share the same bed.
function bed(m) {
	m.block(0, 0, 0, 3 * bay, 3 * bay, 2, carbon);
	for (const [w, h, d, color] of [
		[101, 2, 2, pewter], [99, 4, 10, iron], [100, 14, 1.8, nickel],
		[98, 15.8, 1.2, dark], [96, 17, 1.4, ink],
	]) m.plate(w, h, finish(color), d);
	for (let j = -4; j <= 4; j++) {
		m.block(j * 6, 49.5, 6, 3, 1, 6, carbon);
		m.block(49.5, j * 6, 6, 1, 3, 6, carbon);
	}
	for (const s of [-1, 1]) {
		m.block(s * 37, 49, 5, 10, 3, 8, pewter);
		m.block(49, s * 37, 5, 3, 10, 8, pewter);
		m.smallScrew(s * 37, 50.6, 9);
		m.smallScrew(50.6, s * 37, 9, true);
	}
	// Waiting shoe and sprung guides, clear of the fiber sockets below.
	m.block(-bay, bay, 18.4, 25, 24, 0.6, carbon);
	for (let i = -2; i <= 2; i++)
		m.shaft(-bay + i * 4.4, bay, 18.4, 1.3, 17, i % 2 ? pewter : nickel);
	for (const side of [-1, 1]) {
		m.block(-bay, bay + side * 10.6, 18.4, 25, 3, 4, plum);
		m.block(-bay, bay + side * 10.6, 22.4, 24.6, 2.1, 0.9, nickel);
	}
}

// A continuous paper ribbon is part of the press, separate from the
// caller's queued lookup. The outbound answer travels on the actual fiber.
function ribbon(m, phase, fitted) {
	// Sprockets index half a sheet on each side of the stroke. The paper
	// stops while the die is near the bed and advances as it opens again.
	const feed = (ease(phase / 0.32) + ease((phase - 0.68) / 0.32)) / 2;
	const angle = tau * feed;
	m.block(dieX, paperZ, 18.4, 62, 32, 2.5, dark);
	m.block(dieX, paperZ, 20.9, 32, 30, 3.2, carbon);
	m.block(dieX, paperZ, paperTop - 0.9, 56, 20, 0.9, fitted ? ivory : pewter);
	for (const side of [-1, 1]) for (let i = -4; i < 4; i++)
		m.block(dieX + (i + feed) * 6, paperZ + side * 8.5, paperTop, 2.6, 1.6, 0.3, leather);
	for (const side of [-1, 1]) {
		const x = dieX + side * 26;
		m.shaft(x, paperZ, 24.4, 5.1, 24, leather);
		m.shaft(x, paperZ, 24.4, 3.2, 31, nickel);
		for (const cheek of [-1, 1]) {
			const z = paperZ + cheek * 13.5;
			m.block(x, z, 19, 12, 3, 6, iron);
			m.shaft(x, z, 25, 5.7, 3, pewter);
		}
		m.shaft(x, paperZ + 16.1, 24.4, 3.8, 2.6, dark);
		m.shaft(x + 2 * Math.cos(angle), paperZ + 17.6, 24.4 + 2 * Math.sin(angle), 1.15, 1, nickel);
		m.block(dieX, paperZ + side * 14, 21, 36, 3, 3, iron);
		m.block(dieX, paperZ + side * 14, 24, 35, 2, 0.9, nickel);
	}
}

function foundry(m, fitted) {
	// Deep ink vessel, copper supply to the rear, porcelain pressure gauge.
	m.block(-30, -17, 18.4, 30, 44, 7, iron);
	m.post(-30, -20, 25, 12, 37, ink);
	for (const y of [26, 56]) m.post(-30, -20, y, 12.5, 3.1, pewter);
	m.post(-30, -20, 62, 11, 2, nickel);
	m.post(-30, -20, 64, 6, 3, dark);
	m.tube([[-30, -20, 66], [-30, -20, 72], [-20, -20, 76], [-10, -20, 71], [-10, -20, 62]], 2, 0xbf8157);
	m.shaft(-30, -8, 44, 9.7, 7, iron);
	m.shaft(-30, -4, 44, 8.6, 1.6, nickel);
	m.shaft(-30, -2.9, 44, 7.4, 1.2, fitted ? ivory : pewter);
	m.strut([-30, -1.7, 44], [-34, -1.7, 48], 0.9, carbon);
	m.shaft(-30, -1.7, 44, 1.6, 1.3, dark);

	// Rounded cast-iron back and two concentric sleeves of the punch.
	m.profile(panel(5, 45, 43, 55, 6), 0, -36, 0, 41, fitted ? plum : iron);
	m.profile(panel(7, 47, 35, 41, 4), 0, 5, 0, 2, ink);
	for (let i = 0; i < 4; i++) m.block(8, 7.5, 31 + i * 4, 26, 1.5, 2.4, carbon);
	m.block(5, -15, 72.6, 36, 35, 2.4, nickel);
	m.block(5, -15, 75, 34, 33, 1.2, iron);
	for (let i = -2; i <= 2; i++) m.block(6, -14 + i * 5, 76.2, 24, 2.7, 0.95, dark);
}

function collar(m, fitted) {
	m.block(dieX, 14, 61, 23, 34, 8, fitted ? plum : pewter);
	m.block(dieX, 14, 69, 22, 33, 1.3, nickel);
	m.post(dieX, paperZ, 59, 12, 3, dark);
	m.post(dieX, paperZ, 62, 13, 7, fitted ? plum : iron);
	m.post(dieX, paperZ, 69, 12, 2, nickel);
	m.post(dieX, paperZ, 71, 8.2, 1.3, carbon);
	if (!fitted) m.hex(dieX, paperZ, 72.3, 6.5, 2.5, pewter);
}

// The eccentric's bearing runs in the slide slot. Its 15-unit
// eccentricity gives 30 units of vertical travel, exactly to the paper.
function mechanism(m, angle, fitted, powered) {
	const z = -14, axis = 56;
	const height = axis + 15 * Math.cos(angle);
	const pin = z + 15 * Math.sin(angle);
	m.shaft(31, z, axis, 19.4, 10.5, dark, true);
	m.shaft(37, z, axis, 18.6, 2.3, iron, true);
	m.ring(39, z, axis, 18.9, 1.2, pewter, 'x');
	m.wheel(40, z, axis, 18.5, 16, fitted ? 0xc593d0 : pewter, angle, true);
	if (!fitted) return;
	m.shaft(44, pin, height, 3.6, 6, nickel, true);
	m.shaft(47.4, pin, height, 2.6, 1.2, powered ? 0xe5b970 : leather, true);
	for (const side of [-1, 1]) {
		m.block(45, z, height + side * 5 - 1.3, 3.2, 41, 2.6, nickel);
		m.block(45, z + side * 20.5, height - 6.6, 3.5, 3, 13.2, plum);
	}
	m.block(45, 10, height - 3, 4.5, 15, 6, plum);
	m.strut([45, 17, height], [31, 23, height - 8], 2.6, pewter);
	m.strut([31, 23, height - 8], [dieX, paperZ, height - 8], 3.1, pewter);

	const sole = paperTop + height - (axis - 15);
	m.post(dieX, paperZ, sole, 11, 3.2, carbon);
	m.post(dieX, paperZ, sole + 3.2, 14, 3.2, nickel);
	m.post(dieX, paperZ, sole + 6.4, 12, 2.6, plum);
	m.post(dieX, paperZ, sole + 9, 6.6, 44.8, nickel);
	m.post(dieX, paperZ, sole + 53.8, 12, 3, ink);
	m.post(dieX, paperZ, sole + 56.8, 16.5, 7.2, powered ? violet : iron);
	m.post(dieX, paperZ, sole + 64, 16.9, 1.6, nickel);
	m.post(dieX, paperZ, sole + 65.6, 15.9, 1.4, powered ? plum : ink);
	for (const s of [-1, 1])
		m.box(dieX + s * 5, paperZ, sole + 67, 5, 19, 1.2, lamp(powered ? ivory : 0x9da29e));
}

function signals(m, status) {
	// The pilot is on the right beside the shaft. The left contactor
	// can register a refused admission while another slip is in service.
	for (const [x, z, y, bit, color] of [
		[16, -27, 80, 1, 0x80ffe0], [-41, 14, 42, 2, 0xffb43e], [-41, 14, 57, 4, 0xff534b],
	]) {
		const bottom = bit === 1 ? 74 : bit === 4 ? 53.9 : 18.4;
		m.post(x, z, bottom, 5.2, y - bottom, iron);
		m.post(x, z, y, 6, 2.5, nickel);
		m.drum(x, z, y + 2.5, 5, 8, lamp(status & bit ? color : 0x273845));
		m.post(x, z, y + 10.5, 5.1, 1.4, pewter);
	}
}

export function sealPress(pose, indicators, reverse) {
	return releaseFrame((m, first, move, scene) => {
		const start = first();
		const phase = pose < 3 ? 0 : (pose - 3) / 16;
		bed(m);
		ribbon(m, phase, pose > 0);
		foundry(m, pose > 0);
		const sleeve = first();
		collar(m, pose > 0);
		move(sleeve, 6);
		mechanism(m, phase * tau, pose > 0, pose > 1);
		signals(m, indicators);
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 160, 160, 80, 108, 6).data;
}
