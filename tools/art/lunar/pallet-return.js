// Customer gantry replacement. Ten recessed page sockets, one timing dial
// and a release piston share the crane's original four mounting points.
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, lamp } from './mechanics.js';
const pitch = 22;
const wells = [];
for (let i = -1.5; i < 2; i++)
	for (let j = -1; j <= 1; j++) if (Math.abs(i - j) < 2.5) wells.push([pitch * i, pitch * j]);
wells.sort(([a, b], [c, d]) => a + b - c - d || a - c);
export const sockets = wells.map(([x, z]) => [
	Math.round((x - z) * Math.SQRT1_2),
	Math.round(((x + z) * Math.SQRT1_2 * 14) / 24),
]);
const steel = 0x426586;
const collar = 0x74615a;
function base({ box, block, post, shaft }) {
	block(0, 0, -11, 90, 82, 8, iron);
	block(0, 0, -4, 90, 79, 3, dark);
	for (const s of [-1, 1]) {
		for (const t of [-1, 1]) {
			block(s * 41, t * 39, -12, 9, 9, 10, steel);
			post(s * 43, t * 40, -11, 3, 15, iron);
			post(s * 43, t * 40, 4, 2.6, 1.6, collar);
			post(s * 43, t * 40, 5.5, 1.5, 0.6, lamp(0x9ec7c6));
		}
		block(s * 45, 0, -9, 3, 80, 10, steel);
		block(0, s * 39, -9, 90, 7, 10, steel);
		block(s * 45, 0, 1, 3, 84, 1.4, nickel);
		block(0, s * 39, 1, 88, 7, 1.4, pewter);
		for (let i = -2; i <= 2; i++) {
			block(i * 14, s * 43, -8, 10, 1.5, 7, dark);
			block(s * 47, i * 13, -8, 1.5, 9, 7, dark);
			for (const h of [-6, -3]) {
				block(i * 14, s * 43.9, h, 8, 0.7, 1, pewter);
				block(s * 47.9, i * 13, h, 0.7, 7, 1, pewter);
			}
		}
		for (let k = -3; k <= 3; k++) block(k * 11, s * 39, 2, 6, 2.5, 0.6, collar);
	}
	for (const [x, z] of wells) {
		block(x, z, -2, 21, 21, 3, pewter);
		block(x, z, 1, 19, 19, 0.6, dark);
		for (const dx of [-6, -2, 2, 6]) shaft(x + dx, z, 1.5, 1.1, 16, iron);
	}
	block(33, -22, 0, 17, 18, 6, steel);
	for (const z of [-27, -22, -17]) box(33, z, 6, 14, 2, 2, nickel);
	post(-33, 22, 0, 9, 4, steel);
	post(-33, 22, 4, 7, 2, pewter);
}
function container({ block, box, post }, index, frame) {
	const shade = [0x3a81ac, 0x269a85, 0x9362b4][index];
	const tape = [0x92dafe, 0x8ef1be, 0xe7b0ff][index];
	const h = 2 + frame;
	block(0, 0, 1, 14, 14, h, iron);
	block(0, 0, h, 17, 17, 6, shade);
	block(0, 0, h + 6, 17.5, 17.5, 1.6, 0xb7b9b4);
	block(0, 0, h + 7.6, 15, 15, 1, shade);
	if (index === 2) {
		post(0, 0, h + 8.6, 5, 0.7, lamp(tape));
		post(0, 0, h + 9.3, 2.5, 0.5, dark);
	} else {
		for (const x of index === 0 ? [0] : [-3.8, 3.8]) {
			box(x, 0, h + 8.6, 3.1, 15, 0.7, lamp(tape));
			box(x, 8.65, h, 3.1, 0.6, 6, lamp(tape));
		}
	}
}
function vacancy({ box, block }, frame) {
	block(0, 0, 2, 18, 18, 1, 0x5b2124);
	for (const a of [-1, 1]) box(0, 0, 3, 4, 19, 1, lamp(0xff645a)).rotation.y = (a * Math.PI) / 4;
	// Red mechanical stop on the back lip, capped in white.
	block(0, -7, 2, 14, 3, 4 + frame, 0xae3830);
	box(0, -7, 6 + frame, 14, 3, 2, lamp(0xff5447));
	box(0, -7, 8 + frame, 7, 3, 1, lamp(0xfff6d4));
}
function clock({ shaft, block, box }, frame) {
	const y = 9 + frame;
	block(0, 0, 2, 7, 7, 5 + frame, iron);
	shaft(0, 0, y, 10, 6, collar);
	shaft(0, 3, y, 9, 2, lamp(0xffba46));
	shaft(0, 4, y, 7, 1, dark);
	box(0, 4.7, y - 1, 2.8, 1, 7, lamp(0xffe499));
	box(3, 4.7, y - 1, 6, 1, 2.8, lamp(0xffe499));
}
// Two jaws close around a delivered part with a stale revision. The far
// stop sits behind the rising part and the closer stop covers its foot.
function jaw({ block, box }, frame, side) {
	const edge = side * (9.25 - 0.45 * frame);
	const top = 4 + 0.6 * frame;
	block(0, edge, 1.8, 16, 4, top - 1.8, iron);
	block(0, edge, top, 15, 3.5, 1.5, 0xa53332);
	box(0, edge, top + 1.5, 15, 3, 1.1, lamp(0xff5349));
	for (const x of [-6, 6]) box(x, edge, top + 2.6, 2, 3, 0.65, nickel);
}

export function returns(i, frame, reverse = false) {
	return releaseFrame(
		(m, count, _move, scene) => {
			const start = count();
			if (i === 0) base(m);
			else if (i === 4) vacancy(m, frame);
			else if (i === 5) clock(m, frame);
			else if (i >= 6) jaw(m, frame, i === 6 ? -1 : 1);
			else container(m, i - 1, frame);
			if (i >= 6) {
				for (let n = start; n < count(); n++) scene.children[n].renderOrder = reverse ? count() - n : n;
			}
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
