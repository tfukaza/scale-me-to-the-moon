import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

export function gauge(capacity, running, retry, reverse) {
	return releaseFrame(({ block, box, post, drum, part }, count, _, scene) => {
		const first = count();
		// The meter hangs off the rear right shoulder, above the press
		// coupler. A low enamel bus and two feet carry the tube sockets.
		const x = 35, z = -38;
		block(x - 7, z, 6, 26, 12, 2.4, dark);
		block(x - 8, z, 8.4, 28, 8, 3, pewter);
		for (const offset of [-8, 8]) {
			post(x + offset, z, 7.5, 4.7, 4, 0x285658);
			post(x + offset, z, 11.5, 4.5, 1, nickel);
		}
		block(x, z, 12, 41, 14, 6.4, iron);
		block(x, z, 18.4, 40, 13, 1, nickel);
		block(x, z + 7, 12.4, 37, 1, 5.4, dark);
		block(x, z + 7.6, 13.8, 34, 0.8, 1.4, pewter);
		for (let i = 0; i < 6; i++) {
			box(x - 15 + i * 6, z + 8, 12.9, 0.8, 0.6, 2.9, 0x817663);
		}
		if (retry > 0) {
			// The spring returns the striped flag along the front rail as
			// the measured wait runs down, even after a tube drops.
			const u = x - 15 + (retry - 1 / 12) * (30 * 12 / 11);
			block(u, z + 8.5, 12.8, 9, 3.2, 4.4, iron);
			block(u, z + 10.2, 13.5, 9.2, 1, 7.4, 0xc98d4f);
			for (const i of [-1, 0, 1]) {
				const stripe = box(u + i * 2.7, z + 10.9, 14.5, 1.6, 0.6, 5.8, 0x342b29);
				stripe.rotation.z = -0.5;
			}
			box(u, z + 10.8, 20.8, 8.2, 1.1, 1.7, lamp(0xffdf9f));
		}
		for (let i = 0; i < capacity; i++) {
			const u = x + 13 * (i - (capacity - 1) / 2);
			const on = i < running;
			const cap = on ? 36 : 27.4;
			post(u, z, 19.4, 6.1, 2.3, dark);
			post(u, z, 21.7, 5, 1.2, 0xb7743f);
			drum(u, z, 22.9, 4.5, 4.6, 0x36505b);
			if (on) {
				drum(u, z, 27.4, 3.6, cap - 27.4, lamp(0x39846f));
				part(new T.CylinderGeometry(3.66, 3.66, 7, 12, 1, true, -0.08, 0.6),
					u, z, 31, lamp(0xa7c6b6));
			}
			post(u, z, cap, 4.7, 1.5, nickel);
			drum(u, z, cap + 1.5, 3.9, 1.7, on ? 0xe2dbc4 : 0x637077);
		}
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 56, 48, -24, 44, 6).data;
}
