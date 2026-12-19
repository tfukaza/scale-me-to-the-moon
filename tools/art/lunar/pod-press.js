// A pair of sealed induction heads shares one platen. The caged indicator
// at the end of the bed shows the next pair's admission state.
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, ivory, mint, lamp, tau, panel } from './mechanics.js';

const green = 0x267a78, copper = 0xc87545, oxide = 0x963e32;

function mill(m, step) {
	const moving = step >= 0;
	const turn = Math.max(step, 0) * tau / 12;
	const y = 47.25 - (moving ? (1 - Math.cos(turn)) * 6 : 0);
	m.plate(91, 0, dark, 4);
	m.plate(90, 4, nickel, 2);
	m.plate(88, 6, green, 15);
	m.plate(90, 21, iron, 2);
	m.plate(85, 23, pewter, 1);
	for (const s of [-36, 36]) {
		m.block(s, 44, 6.2, 9, 2, 14.2, iron);
		m.shaft(s, 45.1, 13, 2, 1.4, ivory);
		m.block(44, s, 6.2, 2, 9, 14.2, iron);
		m.shaft(45.1, s, 13, 2, 1.4, ivory, true);
	}
	for (let i = -26; i < 27; i += 5) {
		m.block(i, 44.4, 9, 2.9, 1.8, 9, dark);
		m.block(44.4, i, 9, 1.8, 2.9, 9, dark);
	}
	// Fluted rear arch and the guides running through the travelling yoke.
	m.profile(panel(0, 26, 78, 53, 9), 0, -41, 24, 15, green);
	for (const x of [-33, 33]) {
		m.post(x, -7, 24, 5.5, 40, iron);
		m.post(x, -7, 26, 4.4, 43, nickel);
		m.post(x, -7, y - 2, 6.2, 9, copper);
		m.tube([[x, -30, 60],[x,-9,60],[x,-4,65],[x,-4,72]], 2.3, copper);
	}
	m.block(0, -4, 24, 52, 42, 5, dark);
	m.block(0, -4, 29, 52, 41, 2, nickel);
	for (let i = -21; i < 22; i+= 6) m.shaft(i, 2, 31, 2.6, 33, pewter);
	m.block(0, -4, y, 66, 28, 8, iron);
	m.block(0, 10, y + 2, 54, 2.8, 4.4, nickel);
	for (const x of [-15, 15]) {
		m.post(x, -5, y - 2, 12, 3, copper);
		m.post(x, -5, y + 8, 6, 26, nickel);
		m.post(x, -5, 61, 10, 8, iron);
		m.post(x, -5, 62, 10.6, 3.2, copper);
	}
	m.block(0, -13, 68, 75, 42, 7, green);
	m.block(0, -13, 75, 74, 41, 1.8, ivory);
	// Two sight glasses. One working pair fills one lot.
	for (const x of [-16, 16]) {
		m.post(x, -10, 76.8, 13, 4.3, iron);
		m.post(x, -10, 81.1, 11, 2.1, copper);
		m.drum(x, -10, 83.2, 9, 15, moving ? lamp(mint) : dark);
		for (let i = 0; i < 4; i++) {
			const a = (i + 0.5) * tau / 4;
			m.post(x + 10 * Math.cos(a), -10 + 10 * Math.sin(a), 82, 1.25, 17, nickel);
		}
		m.post(x, -10, 98.2, 11.5, 3.4, green);
		m.post(x, -10, 101.6, 8.7, 2.4, nickel);
		m.post(x, -10, 104, 4.2, 3.2, copper);
		m.tube([[x,-11,106],[x,-16,110],[x,-27,110],[x,-34,103],[x,-34,76.6]], 2.1, copper);
	}
	// The eccentric pin follows the same crank as the die.
	m.shaft(36, -14, 47, 19.2, 7, iron, true);
	m.shaft(40.1, -14, 47, 17.3, 1.7, oxide, true);
	m.ring(41.2, -14, 47, 16.1, 1.4, nickel, 'x');
	for (let i=0; i < 4; i++) {
		const a = i * tau / 4 + turn;
		m.strut([42, -14, 47], [42,-14 + 14 * Math.sin(a),47 + 14 * Math.cos(a)], 1.7, ivory);
	}
	m.shaft(43, -14, 47, 4.9, 3.6, iron, true);
	m.shaft(44, -14 + 9 * Math.sin(turn), 47 + 9 * Math.cos(turn), 2.4, 3.2, nickel, true);
}

function interlock(m, state) {
	// An enamel indicator down by the sill carries a stop bar, two warm
	// ribbons or a pair of live contacts. No extra Pod appears on a wait.
	m.block(0, 33, 24, 54, 15, 16, green);
	m.block(0, 33, 40, 55, 15, 1.9, nickel);
	m.block(0, 41, 26, 46, 2.1, 12.5, dark);
	for (const x of [-20,20]) m.shaft(x,42.2,32,1.8,1.5,nickel);
	if (state === 'pending') {
		m.box(0, 42.8, 30, 30, 1.2, 5, lamp(0xff6446));
	} else if (state !== 'idle') {
		for (const x of [-8,8]) m.box(x,42.8,28.5,10.9,1.2,7.1,lamp(state === 'warming' ? 0xffbc53 : mint));
	}
}
export function podPress(step, state, reverse) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count();
		mill(m,step);
		interlock(m,state);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count()-i : i;
	},160,176,80,122,6).data;
}
