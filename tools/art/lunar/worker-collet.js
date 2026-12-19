import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, ivory, lamp, mint } from './mechanics.js';

// A removable fin gauge docks in two slide rails. The blue enamel
// cheeks share the swept profile of the two leading edges on the tray.
function gauge(m, selected) {
	for (const s of [-1, 1]) {
		const z = s * 6;
		m.block(0, z, 3.5, 18, 4.1, 3.3, iron);
		m.block(0, z, 6.8, 20, 4.5, 1.4, nickel);
		function cheek(points, depth, off, color) {
			const profile = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
			m.part(new T.ExtrudeGeometry(profile, { depth, bevelEnabled: false }), 0, z + off, 8.2, color);
		}
		cheek([[-9, 0], [10, 0], [10, 4.7], [-1, 14.8], [-9, 14.8]], 4.5, -2.25, 0x276ed4);
		cheek([[-9, 2], [10, 2], [10, 4], [-9, 4]], 0.3, 2.25, lamp(ivory));
		cheek([[5, 5], [9, 5], [-1.5, 14.8], [-5.5, 14.8]], 0.3, 2.25, lamp(0x99d7ff));
		m.block(-5, z, 23, 8, 5, 1.6, pewter);
		m.block(-5, z, 24.6, 4.8, 4, 1.1, nickel);
	}
	// Fluted ceramic handle, locked into the two uprights.
	m.shaft(-5, 0, 18, 2.6, 19, iron);
	m.shaft(-5, 0, 18, 2.95, 7, selected ? lamp(mint) : ivory);
	for (const v of [-1.5, 1.5]) m.shaft(-5, v, 18, 3.05, 0.7, pewter);
}

export function workerCollet(index, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		const on = index & 1, selecting = index > 1;
		if (index !== 4) {
			m.block(0, 0, 0, 27, 25, 2.3, dark);
			m.block(0, 0, 2.3, 25, 23, 1.2, iron);
			for (const side of [-1, 1]) {
				m.block(0, 10 * side, 3.5, 25, 2.8, 2.7, pewter);
				m.block(0, 10 * side, 6.2, 15, 1.5, 0.7, selecting ? lamp(mint) : nickel);
				m.block(0, 6 * side, 3.5, 22, 4.4, 0.6, dark);
			}
			m.block(12.1, 0, 3.5, 2.6, 21, 2.6, on ? 0x387ac0 : iron);
			m.block(13.4, 0, 3.7, 0.5, 10, 2, lamp(selecting ? mint : on ? ivory : dark));
		}
		if (on || index === 4) gauge(m, selecting);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 48, 52, 24, 34, 6).data;
}
