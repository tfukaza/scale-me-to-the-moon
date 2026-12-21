import { iron, nickel, lamp, dark } from './mechanics.js';
const blue = 0x476985,
	cobalt = 0x354f67,
	navy = 0x243445,
	rim = 0x708799,
	shoe = 0xa39f94,
	highlight = 0xd5d1bc,
	recess = 0x13181d;
// Three shutters in the left jamb show pressure behind the wall. A
// partial stroke exposes the leading brass edge before the amber glass.
// The signal and the fork have different jobs and independent pivots.
export const queueRegisterMount = [-41, 7, 40];
export function queueRegister({ block, box, shaft }, step) {
	const [x] = queueRegisterMount;
	block(x, 40, 7, 15, 10, 31, iron);
	block(x, 45.5, 8, 14, 2, 29, cobalt);
	block(x, 47, 10, 12, 1.5, 24, recess);
	for (const h of [7, 36]) {
		block(x, 42, h, 16, 12, 2, rim);
		for (const d of [-5, 5]) shaft(x + d, 48.4, h + 1, 1, 1, nickel);
	}
	for (let row = 0; row < 3; row++) {
		const base = 11 + 8 * row;
		const open = Math.min(3, Math.max(0, step - 3 * row));
		box(x, 48, base, 10, 1, 6, open ? lamp(0xffab35) : dark);
		if (open < 3) {
			block(x, 49, base + 2 * open, 10, 0.8, 6 - 2 * open, blue);
			block(x, 49.7, base + 2 * open, 10, 0.8, 1.2, open ? highlight : shoe);
		} else box(x, 49, base + 4, 10, 0.8, 2, lamp(0xffedb1));
	}
}
