import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const enamel = 0x456985;
const copper = 0xc4773d;

// Two telescoping masts carry the receiving deck. Keep the center hollow for the jib.
function gantry({ post, block, strut }) {
	for (const s of [-1, 1]) {
		const x = 34 * s,
			z = -x;
		block(x, z, 0, 19, 19, 6, iron);
		block(x, z, 6, 15, 15, 6, enamel);
		post(x, z, 10, 5, 141, pewter);
		post(x + 6, z + 6, 10, 2, 135, copper);
		for (let h = 10; h < 140; h += 32) {
			block(x, z, h, 12, 12, 6, iron);
			block(x, z, h + 6, 11, 11, 1.6, nickel);
			block(x, z, h + 2, 13, 13, 1.6, copper);
		}
		block(x, z, 144, 16, 16, 8, enamel);
		strut([x, z, 98], [x * 0.38, z * 0.38, 148], 3, iron);
		strut([x, z, 45], [-x, -z, 105], 2.6, pewter);
		strut([x, z, 138], [-x, -z, 138], 2.2, iron);
	}
}
// A recessed center column between priority decks keeps both front rails visible.
function housing({ block, post }) {
	block(0, 0, 11, 52, 52, 28, dark);
	for (const s of [-1, 1]) {
		block(s * 26, 0, 11, 3, 52, 25, iron);
		block(0, s * 26, 11, 52, 3, 25, iron);
		for (let j = -2; j <= 2; j++) {
			block(s * 28, j * 8, 15, 1.5, 3, 14, pewter);
			block(j * 8, s * 28, 15, 3, 1.5, 14, pewter);
		}
		post(s * 38, -s * 38, 9, 5, 26, copper);
		for (const y of [10, 28]) post(s * 38, -s * 38, y, 6, 4, iron);
	}
}
function socket({ block, post }) {
	block(0, 0, -7, 23, 23, 7, iron);
	block(0, 0, -1, 25, 25, 1.5, pewter);
	block(0, 0, 1, 19, 21, 2, dark);
	block(0, 0, 3, 15, 19, 1, enamel);
	for (const s of [-1, 1]) {
		block(s * 11, 0, 1, 3, 24, 5, enamel);
		block(s * 11, 0, 6, 2, 22, 1, copper);
		post(s * 10, 11, -5, 2, 10, iron);
		block(s * 10, 11, 5, 3, 3, 2, lamp(0xffda83));
	}
}

// Enamel discriminators bolted to each intake. Cast one recessed lens per class.
function lens(m, rush, active) {
	const face = (r, n, d, c) => {
		const shape = new T.CircleGeometry(r, n, Math.PI / 2);
		shape.rotateY(Math.PI / 4);
		m.part(shape, d, d, 0, c);
	};
	m.block(0, 0, -6, 10, 10, 12, iron);
	face(8, 8, 4, active ? lamp(0xfff1ca) : nickel);
	face(6.8, 8, 4.4, dark);
	face(rush ? 4.2 : 5.4, rush ? 20 : 4, 5, lamp(active ? 0xffffff : rush ? 0xff922c : 0x53f3ce));
}
export function frames(i) {
	return releaseFrame(
		i < 3 ? [gantry, housing, socket][i] : (m) => lens(m, i % 2 === 0, i >= 5),
		160,
		224,
		80,
		178,
		6,
	).data;
}
