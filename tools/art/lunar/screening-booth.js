import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, ivory, lamp, tau } from './mechanics.js';

const enamel = 0x237879, orange = 0xee633b;
const cassette = 18;
const lip = 10.8;
export const boothRegister = {
	width: 112, height: 134, pivot: [56, 86], columns: 4,
	loadFrames: 8, filmFrames: 15,
	seat: projectPoint(0, cassette, lip),
};

function loader(m, opening, engaged) {
	m.block(0, cassette, 6, 24, 23, 2, iron);
	m.block(0, cassette, 8, 18, 18, 0.5, dark);
	for (const side of [-1, 1]) {
		m.block(10.3 * side, cassette, 8, 2.6, 21, lip - 8, nickel);
		m.block(11.5 * side, cassette, 7.6, 1.1, 19, 2.8, pewter);
		const width = 9.4 - 7.8 * opening;
		const x = side * (9.5 - width / 2);
		m.block(x, cassette, lip - 0.8, width, 17.8, 0.7, iron);
		m.block(x - side * (width / 2 - 0.45), cassette, lip, 0.9, 17.8, 0.5, ivory);
	}
	m.block(0, cassette + 10, 7.2, 22, 2.7, lip - 7.42, enamel);
	m.box(0, cassette + 11.4, 8.5, 7, 0.7, 1.35, engaged ? lamp(0x9ce6c8) : dark);
}

// The film runs on the +Z phosphor face of a field monitor. Use the
// monitor's local axes for every detail, down to the fins and perforations.
function monitor({ box, shaft }, pose) {
	box(0, -6, 12, 78, 20, 61, iron);
	box(0, -4, 13, 80, 15, 59, enamel);
	box(0, 3, 13.5, 77, 6, 58, ivory);
	box(0, 5, 16, 72, 5, 53, dark);
	box(0, 7, 18, 68, 3, 49, pose ? lamp(0x123b57) : 0x142736);
	for (const x of [-31, 31]) for (let h = 21; h < 67; h += 6)
		box(x, 8.6, h, 3, 0.6, 3, pose ? lamp(0x93b7b5) : iron);
	if (!pose) {
		for (const x of [-7, 0, 7]) box(x, 8.8, 41, 4, 1, 3, pewter);
		return;
	}
	const t = (pose - 1) / 14;
	shaft(-17, 9, 55, 6, 1, lamp(0xffcf7a), false);
	for (const [x, h] of [[-12, 38], [-23, 46], [0, 61], [18, 50], [23, 62], [14, 32]])
		box(x, 8.9, h, 2, 0.6, 2, lamp(0xa2e0e3));
	for (const x of [-23, -15, -7, 1, 9, 17, 25])
		box(x, 9, 19, 8, 1, 3 + Math.abs(Math.sin(x)) * 4, lamp(0x39848b));
	const y = 28 + t * t * 16;
	const red = lamp(0xff6637), white = lamp(0xfff6cf);
	box(2, 9.1, 23, 5, 1, y - 22, lamp(0xffc447));
	for (const s of [-1, 1]) {
		box(2 + s * 6, 9.3, y - 1, 4, 1, 7, red);
		box(2 + s * 4.7, 9.2, y + 4, 2, 1, 4, red);
	}
	box(2, 9.5, y + 1, 8, 1.5, 13, white);
	box(2, 9.6, y + 13, 8, 1.5, 3, red);
	box(2, 9.4, y + 15, 4, 1, 3, red);
	shaft(2, 10.4, y + 9, 2.3, 1, dark, false);
	for (const x of [-19, -10, 13, 20])
		shaft(x, 10, 22 + (pose % 3), 3 + Math.sin(x + pose) * 1.5, 1.1, lamp(0xa9d6cf), false);
}

export function boothFrame(pose, reverse) {
	const { width, height, pivot, loadFrames } = boothRegister;
	const projection = Math.max(0, pose - loadFrames);
	const loading = pose > 0 && pose <= loadFrames;
	const opening = loading ? Math.min(1, pose / 2, (loadFrames - pose) / 2) : 0;
	return releaseFrame((m, first, _, scene) => {
		const start = first();
		const { box, block, strut, shaft } = m;
		// The feet share the receiving station's rear rail one tile
		// behind the transfer well. The optical unit sits 16 pixels up.
		for (const x of [-32, 32]) {
			block(x, 0, -24, 10, 16, 3, iron);
			block(x, 0, -21, 6, 10, 17, enamel);
			block(x, 0, -10, 8, 12, 2, nickel);
		}
		block(0, 0, -4, 82, 56, 5, dark);
		block(0, 0, 1, 80, 54, 5, pewter);
		block(0, -5, 6, 72, 32, 8, enamel);
		monitor(m, projection);
		for (const x of [-1, 1]) {
			strut([36 * x, -23, 6], [37 * x, -13, 53], 2.1, nickel);
			block(40 * x, -5, 32, 4, 12, 18, orange);
		}
		for (const x of [-23, 23]) block(x, 16, 6, 22, 17, 7, iron);
		for (const x of [-23, 23]) {
			shaft(x, 19, 14, 10, 5, dark, false);
			shaft(x, 22, 14, 8.5, 2, nickel, false);
			for (let i = 0; i < 3; i++) {
				const a = i * tau / 3 + pose * 0.22;
				shaft(x + Math.cos(a) * 4.8, 23.1, 14 + Math.sin(a) * 4.8, 2, 1, dark, false);
			}
		}
		loader(m, opening, pose > 0);
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, width, height, ...pivot, 6).data;
}
