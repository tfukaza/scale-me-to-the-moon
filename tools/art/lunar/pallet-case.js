// Inspection drawer. Six indexed nests share a folded lid, side latches and
// front signal rail. Local +X follows the long axis toward screen right.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const body = 0x395575,
	edge = 0x698caf,
	brass = 0xc38943;
const up = new T.Vector3(0, 1, 0);
const tilt = Math.asin(14 / 24);
const width = 48;
const bay = (i) => (i - 2.5) * width;
export const sockets = Array.from({ length: 6 }, (_, i) => [bay(i), Math.round(-4 * Math.sin(tilt))]);

function build(m, mode) {
	const rail = (mesh) => {
		mesh.position.applyAxisAngle(up, Math.PI / 4);
		mesh.rotateOnWorldAxis(up, Math.PI / 4);
		return mesh;
	};
	const box = (...args) => rail(m.block(...args));
	const post = (...args) => rail(m.post(...args));
	const strip = (...args) => rail(m.box(...args));
	function face(x, z, y, w, h, d, c, angle = 0) {
		const plate = m.box(x, z, y - h / 2, w, d, h, c);
		plate.rotation.set(-tilt, 0, angle, 'YXZ');
		return rail(plate);
	}
	if (mode !== 'case') {
		const signal = {
			primary: [1, 0x47b9ff],
			secondary: [2, 0x6cf998],
			cache: [3, 0xd6a1ff],
			good: [1, 0x73ef90],
			reject: [0, 0xff5546],
			empty: [0, 0xff5546],
		}[mode];
		const [count, color] = signal;
		const lit = lamp(color);
		strip(0, -24, 44, 11, 1.5, 1.6, lit);
		if (count) {
			for (let i = 0; i < count; i++) face((i - (count - 1) / 2) * 7, 30, -9.8, count === 1 ? 13 : 4, 4, 1, lit);
			for (const s of [-1, 1]) strip(s * 16, -4, 1.4, 2, 9, 0.7, lit);
		} else {
			// Red stop bars, separate from the identification tags on the cargo.
			for (const s of [-1, 1]) {
				face(0, 30, -9.8, 11, 2.6, 0.8, lit, (s * Math.PI) / 4);
				strip(s * 16, -4, 1.4, 2, 13, 0.7, lit);
			}
			if (mode === 'empty') {
				post(0, -4, 0, 14.6, 0.6, 0x7d2727);
				post(0, -4, 0.6, 12, 0.5, 0x211a29);
				for (const s of [-1, 1]) {
					strip(s * 11, 13, 0, 8, 3, 1.1, lit);
					strip(s * 8, -20, 0, 7, 3, 1, lit);
				}
			}
		}
		return;
	}

	// A deep curtain behind the cutaway isolates the small cargo silhouettes.
	box(0, -31, -10, 298, 7, 60, body);
	box(0, -27, 0, 288, 2, 45, dark);
	box(0, -31, 50, 298, 7, 2, edge);
	for (const s of [-1, 1]) {
		box(s * 145, -28, -6, 7, 5, 57, nickel);
		box(s * 143, -26, 38, 8, 4, 9, brass);
		box(s * 143, -24, 40, 4, 3, 4, iron);
	}
	box(0, 0, -15, 298, 57, 13, body);
	box(0, 0, -2, 292, 54, 2, iron);
	box(0, 26, -18, 295, 6, 3, dark);
	for (let i = 0; i < 6; i++) {
		const x = bay(i);
		box(x, -25, 3, 44, 2, 38, 0x182532);
		for (const s of [-1, 1]) {
			box(x + s * 21, -24, 0, 2, 2, 42, iron);
			box(x + s * 22, 0, 0, 1.8, 51, 1, pewter);
			post(x + s * 19, 22, 0, 1.1, 1, nickel);
			box(x + s * 16, -4, 0, 4, 14, 1, nickel);
			box(x + s * 16, -4, 1, 2.5, 10, 0.4, dark);
		}
		post(x, -4, 0, 14.5, 0.5, pewter);
		post(x, -4, 0.5, 13, 0.4, dark);
		for (const dx of [-7, 0, 7]) box(x + dx, -4, 0.9, 2, 16, 0.4, iron);
		box(x, -26, 44, 12, 2, 2, 0x92a7b2);
		box(x, 21, 0, 37, 2, 1, dark);
		face(x, 28, -8, 32, 10, 2, nickel);
		face(x, 29, -8.8, 28, 8, 2, dark);
	}
	for (const x of [-96, 0, 96]) {
		box(x, 26, -16, 10, 8, 16, iron);
		box(x, 27, -10, 8, 9, 11, brass);
		box(x, 31, -8, 4, 2, 5, dark);
		box(x, -24, 1, 11, 7, 4, pewter);
	}
	for (const s of [-1, 1]) {
		box(s * 148, 0, -16, 8, 59, 21, body);
		box(s * 148, 0, 5, 8, 57, 1, nickel);
		box(s * 151, 0, -7, 8, 34, 7, dark);
		box(s * 155, 0, -6, 5, 35, 7, brass);
		for (const z of [-24, 24]) post(s * 148, z, 6, 1.6, 1.1, iron);
	}
}

export function caseFrame(mode) {
	return releaseFrame((m) => build(m, mode), 320, 176, 160, 122, 6).data;
}
