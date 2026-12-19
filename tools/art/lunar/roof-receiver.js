import { releaseFrame } from './models.js';
import { dark, iron, lamp, nickel, pewter } from './mechanics.js';

// The wall, the cable plug and the optical trace share the same centre.
// Local +X points out of the roof. The shoe sits eight art pixels below
// the contact, with the whole 22 × 13.5 casting behind the wall.
const ground = -8 / Math.sqrt(1 - (14 / 24) ** 2);
const cream = 0xe9dfbf;

export function receiverFrame(side, size, scale) {
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		const { block, post, shaft, box, ring } = m;
		block(-6.75, 0, ground, 13.5, 22, 2.1, dark);
		block(-6.75, 0, ground + 2.1, 13.5, 21, 1.4, pewter);
		block(-6.5, 0, ground + 3.5, 11, 18, 12.8, iron);

		// Recessed optical seat. The existing jack supplies the rubber
		// strain relief and ferrule once the cable is fitted.
		shaft(-0.55, 0, 0, 7.4, 1.1, dark, true);
		ring(-1, 0, 0, 7.2, 0.95, nickel, 'x');
		shaft(-0.35, 0, 0, 3.5, 0.8, 0x316066, true);
		for (const s of [-1, 1]) {
			block(-6.75, 9 * s, ground + 3.5, 11.5, 2.8, 14, nickel);
			block(-6.75, 10.4 * s, ground + 5.1, 6.5, 1, 9.4, pewter);
			shaft(-6.75, 10.5 * s, 0, 2.2, 1, dark);
			shaft(-6.75, 10.65 * s, 0, 1.3, 1.1, nickel);
		}
		for (const z of [-4, 0, 4]) block(-12.6, z, -4.8, 1.2, 2, 9, pewter);
		block(-6.75, 0, 6.5, 12.5, 20.8, 1.9, nickel);
		block(-6.75, 0, 8.4, 11, 18.5, 1.3, cream);
		for (const z of [-7, 7]) post(-6.75, z, 9.7, 1.45, 0.6, iron);
		block(-6.75, 0, 9.7, 6.4, 10.2, 0.5, dark);
		box(-6.75, 0, 10.2, 3.6, 7.6, 0.6, lamp(0x8cead5));

		const angle = -side * Math.PI / 2;
		for (let i = start; i < scene.children.length; i++) {
			const part = scene.children[i];
			part.position.applyAxisAngle(scene.up, angle);
			part.rotateOnWorldAxis(scene.up, angle);
		}
	}, size, size, size / 2 + 0.5, size / 2 + 0.5, scale).data;
}
