// Rigid trunk with a nickel rim, burnished shoulders and recessed glass.
// Each layer projects onto the same centerline as the traffic.
import * as T from 'three';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { releaseFrame } from './models.js';

const rise = Math.SQRT2 * 14 / Math.sqrt(24 ** 2 - 14 ** 2);
export function fabricRail(m, path, live = true, mask = false) {
	const pipe = (radius, offset, height, color) =>
		m.part(new T.TubeGeometry(path, 72, radius, 24), offset, offset,
			height + offset * rise, mask ? lamp(0) : color);
	pipe(5.2, 0, -2.4, dark);
	pipe(4.55, 0.9, -1.15, live ? nickel : pewter);
	pipe(3.85, 1.7, 0, live ? 0x826440 : iron);
	pipe(3.05, 2.7, 0, 0x101823);
	pipe(1.35, 4.0, 0, lamp(live ? 0x304755 : 0x303842));
}

// Both the one-tile junction and the large patch panel carry the same
// square ceramic insert. Its lattice marks a shared route from a distance.
function insert(m, x, z, h, size, live, lit = false) {
	m.block(x, z, h, size, size, 1.2, dark);
	const ceramic = lamp(lit ? 0xffecc3 : live ? 0x42606b : 0x35414f);
	for (const s of [-1, 1]) {
		m.box(x + s * size * 0.19, z, h + 1.2, size * 0.12, size * 0.83, 0.75, ceramic);
		m.box(x, z + s * size * 0.19, h + 1.2, size * 0.83, size * 0.12, 0.75, ceramic);
	}
}

export function junction(m, live) {
	// Keep the grille above the collets and centred on the optical path.
	const offset = (13.5 - 5.7) / rise;
	m.plate(21, 0, dark, 6);
	m.box(offset, offset, 6, 18, 18, 4, dark);
	m.box(offset, offset, 10, 16, 16, 1.5, live ? nickel : pewter);
	insert(m, offset, offset, 11.5, 13, live);
}

export function panel(activity, reverse) {
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		m.plate(67.5, 0, dark, 4);
		m.plate(66, 4, iron, 6);
		m.plate(67, 10, nickel, 2);
		m.plate(63, 12, 0xb98547, 2);
		m.plate(60, 14, iron, 2);
		// Three terminal groups on each face. The central optical glass
		// is recessed below paired nickel shutters on guide rails.
		for (const s of [-1, 1]) for (const p of [-17, 0, 17]) {
			m.block(s * 24, p, 16, 8, 12, 3, dark);
			m.block(p, s * 24, 16, 12, 8, 3, dark);
			m.block(s * 24, p, 19, 4, 9, 1, pewter);
			m.block(p, s * 24, 19, 9, 4, 1, pewter);
		}
		m.plate(37, 16, dark, 1.2);
		insert(m, 0, 0, 17.2, 29, true, activity > 0);
		for (const s of [-1, 1]) {
			m.box(0, s * 17, 17.3, 36, 3, 3, nickel);
			m.box(s * 16.4, 0, 17.3, 2, 31, 2, pewter);
			const plate = s * (5.7 + [0, 3, 6, 10][activity]);
			m.box(plate, 0, 19, 9.5, 27, 2.2, 0x45536a);
			m.box(plate - s * 3.4, 0, 21.2, 2, 25, 1, nickel);
			m.box(plate + s * 1.4, 0, 21.2, 1.5, 16, 0.7, 0xaf8758);
		}
		for (const s of [-1, 1]) for (const t of [-1, 1])
			m.post(s * 26, t * 26, 16, 2, 2, nickel);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 112, 88, 56, 52, 6).data;
}

// A freestanding two-tile steel cabinet takes the same replaceable Pod
// head and RAM shutters as the sockets in a larger server rack.
export function cabinet(renderer, reverse) {
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		const enamel = renderer ? 0x366577 : 0x35577b;
		m.plate(67, 0, dark, 4);
		m.plate(66, 4, pewter, 3);
		m.plate(60, 7, enamel, 17);
		m.plate(62, 24, nickel, 2);
		m.plate(61, 26, iron, 2);
		m.plate(38, 28, dark, 2);
		for (const s of [-1, 1]) {
			// Cable mouth in each wall. Keep the two cooling banks clear.
			m.block(s * 30, 0, 7, 3, 12, 9, dark);
			m.block(0, s * 30, 7, 12, 3, 9, dark);
			for (const a of [-1, 1]) {
				m.block(s * 30, a * 16, 9, 2, 15, 13, iron);
				m.block(a * 16, s * 30, 9, 15, 2, 13, iron);
				for (const h of [11, 15, 19]) {
					m.block(s * 31, a * 16, h, 1.4, 13, 1.2, pewter);
					m.block(a * 16, s * 31, h, 13, 1.4, 1.2, pewter);
				}
				m.post(s * 25, a * 25, 28, 2.2, 2, nickel);
			}
			m.block(-24, s * 10, 28, 7, 14, 3, enamel);
			m.block(s * 10, -24, 28, 14, 7, 3, enamel);
		}
		if (renderer) for (const s of [-1, 1]) {
			m.post(s * 21, -21, 28, 5, 13, dark);
			m.post(s * 21, -21, 41, 6, 2, nickel);
			m.post(s * 21, -21, 43, 4, 2, 0xc88742);
		} else {
			m.block(-23, -4, 28, 9, 30, 11, enamel);
			m.block(-23, -4, 39, 10, 31, 2, nickel);
		}
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 112, 108, 56, 72, 6).data;
}
