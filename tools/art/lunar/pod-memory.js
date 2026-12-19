import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, ivory, lamp } from './mechanics.js';

// Local RAM in the front 2×2 program socket. The indexed cam selects
// retention, independent of whether any drawing is presently cached.
export function memoryFrame(stop, reverse, clip = false, held = false) {
	return releaseFrame(
		({ plate, block, box, post, shaft, drum }, first, _move, scene) => {
			const start = first();
			const jade = 0x197576,
				deep = 0x114653,
				amber = 0xe58a34;
			plate(54, 0, dark, 1.6);
			plate(52.5, 1.6, pewter, 1.5);
			plate(51, 3.1, iron, 2.6);
			plate(50, 5.7, nickel, 1.2);
			plate(48, 6.9, deep, 2.4);
			plate(46, 9.3, jade, 1.7);
			for (const z of [-17, 17]) {
				block(24, z, 2.7, 3, 5, 7.6, pewter);
				block(-17, -z, 11, 4, 5.6, 1.5, nickel);
				post(-17, -z, 12.5, 1.1, 0.9, iron);
			}

			if (stop >= 0) {
				// Three glass delay lines slide into ribs in the enamel casting.
				block(-5.4, -5.9, 11, 34, 28, 1.8, dark);
				for (let i = 0; i < 3; i++) {
					const z = i * 9 - 15;
					const top = 26 - i * 1.8;
					block(-5, z, 12.8, 32, 6.8, 2.2, pewter);
					block(-5, z, 15, 27.5, 4, top - 15, jade);
					box(-5, z + 2.4, 16, 25, 1.1, top - 17, lamp(0x34b3b6));
					box(-5, z, top, 27, 4.1, 1.7, lamp(0x9af4df));
					for (const x of [-19.4, 9.4]) {
						block(x, z, 15, 3.4, 5.8, top - 12.8, iron);
						block(x, z, top + 2.2, 3.6, 5.9, 0.9, nickel);
					}
				}

				// The clock is a setting, not a countdown or a hit signal.
				const x = 1,
					height = 18;
				block(x, 13, 11, 25, 10, 9, deep);
				shaft(x, 15, height, 12.6, 9, deep);
				shaft(x, 20, height, 12.1, 2, nickel);
				shaft(x, 21.6, height, 10.8, 1.4, dark);
				drum(x, 22.6, height - 0.5, 9.1, 1, lamp(0xffb350)).rotation.x = Math.PI / 2;
				for (const a of [-1.16, 0, 1.16]) {
					box(x + 7.6 * Math.sin(a), 23.5, height - 1 + 7.6 * Math.cos(a), 1.8, 0.7, 2, lamp(iron));
				}
				const angle = (stop - 1) * 1.16;
				const hand = box(x, 24.3, height, 2.5, 1, 7, lamp(dark));
				hand.rotation.z = -angle;
				hand.position.x += 3.5 * Math.sin(angle);
				hand.position.y = height + 3.5 * Math.cos(angle);
				shaft(x, 25.1, height, 2.4, 1.2, iron);
				shaft(x, 26, height, 1, 1, ivory);
			} else {
				// Blank off the glass lines when no copy is kept. The clip still
				// carries a read until the response comes back to this Pod.
				block(-7, 0, 11, 29, 37, 3, deep);
				for (const z of [-12, -6, 0, 6, 12]) {
					block(-7, z, 14, 24, 3, 2, pewter);
					block(-8, z, 16, 18, 2.4, 1.2, nickel);
				}
				block(-7, 17, 11, 23, 3, 6, iron);
				block(-7, 19, 12, 15, 1.5, 3, nickel);
			}

			if (clip) {
				// Two jaws and a sprung yoke. The contact closes while another
				// caller waits on a read. No motion is driven by the TTL cam.
				const coral = 0xd45539;
				const paint = 0xfe794b;
				block(17, -1, 11, 12, 39, 4, deep);
				block(17, -1, 15, 11, 33, 2.5, nickel);
				block(17, -1, 17.5, 8, 30, 2.5, iron);
				const grip = held ? 24 : 33;
				for (const z of [-16, 14]) {
					block(17, z, 17.5, 10, 6, 8, coral);
					post(17, z, 25.5, 1.8, 9, nickel);
					post(17, z, 34.5, 2.5, 1.5, dark);
					post(17, z, 36, 1.6, 1.1, ivory);
					block(17, z, grip, 12, 6.5, 3.5, iron);
				}
				block(17, -1, grip, 9, 30, 4, coral);
				block(17, -1, grip + 4, 8.5, 28, 1.4, paint);
				for (const z of [-8, 6]) block(17, z, grip + 5.4, 8.6, 4, 0.9, ivory);
				block(17, -1, grip - 4, 7, 19, 4, dark);
				box(21, -1, grip - 3.4, 1.2, 16, 3, held ? lamp(0xfff6cb) : pewter);
			} else {
				// The right-hand detents repeat the pointer position in silhouette.
				block(18, -1, 11, 9.4, 34, 3.6, iron);
				for (let i = 0; i < 3; i++) {
					const z = 10 - i * 11;
					block(18, z, 14.6, 8, 8, 1.5, nickel);
					block(18, z, 16.1, 6.2, 6.5, 1.5, dark);
					if (i <= stop) {
						block(18, z, 17.6, 4, 4.4, 8, pewter);
						block(18, z, 25.6, 6.4, 5.9, 6, amber);
						box(18, z, 31.6, 6.5, 6, 1.6, lamp(0xffd281));
					}
				}
			}
			for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
		},
		78,
		65,
		39,
		43,
		6,
	).data;
}
