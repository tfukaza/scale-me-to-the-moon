// A telescoping indicator bolts to the rear of the dispatch lens. The
// original lens and its socket are always drawn over the foot of the lift.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

const amber = lamp(0xffb62c), red = lamp(0xff4437), cyan = lamp(0x69f5ff);
const front = Math.PI / 4;

// Face the indicators along the same diagonal as the intake lens.
function casting(m, state, step) {
	const h = 9 + 3 * step;
	const block = (x, y, z, w, height, depth, color) =>
		m.box(x, z, y, w, depth, height, color);
	function plate(points, z, depth, color) {
		const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y + h)));
		m.part(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), 0, z, 0, color);
	}
	block(0, 3, -1, 12, 5, 5, iron);
	block(0, 7, -1, 13, 1.6, 5.4, pewter);
	for (const s of [-1, 1]) {
		block(s * 4, 8, -1.5, 3, h - 7, 3, dark);
		block(s * 4, 8, 0.42, 1.5, h - 7, 0.82, lamp(nickel));
	}
	if (state === 0) {
		// Backoff. A wide striped stop travels on the two guide rods.
		block(0, h - 4, 0, 20, 8, 3.2, dark);
		block(0, h - 3, 1.7, 18, 6, 0.5, amber);
		for (const x of [-6, 0, 6])
			plate([[x - 3, -3], [x, -3], [x + 3, 3], [x, 3]], 2, 0.35, dark);
	} else if (state === 1) {
		// Loss. Two interlocked red arms cross at the shear pin.
		for (const s of [-1, 1]) {
			const arm = (a, b) => [[-a, -s * b], [-b, -s * a], [a, s * b], [b, s * a]];
			plate(arm(8, 3.5), 0.25 + s * 0.69, 1.3, dark);
			plate(arm(7, 4), 2.8 + s * 0.26, 0.3, red);
		}
		block(0, h - 1, 3.3, 2, 2, 0.6, lamp(0xffdca4));
	} else {
		// Requeue. The two inturned catches keep the delivery captive.
		block(0, h - 6, 0, 16, 4, 3, iron);
		for (const s of [-1, 1]) {
			block(s * 6, h - 5, 0.2, 5, 12, 3, dark);
			block(s * 5, h + 2, 0.3, 7, 5, 3.2, dark);
			block(s * 6, h - 4, 2, 3, 10, 0.8, cyan);
			block(s * 5, h + 3, 2.2, 5, 3, 0.7, cyan);
		}
		block(0, h - 5, 1.8, 10, 2.5, 0.5, nickel);
	}
}

export function breakerFrame(state, step, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const first = count();
		casting(m, state, step);
		for (let i = first; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.position.applyAxisAngle(new T.Vector3(0, 1, 0), front);
			mesh.rotation.y = front;
			mesh.renderOrder = reverse ? count() - i : i;
		}
	}, 32, 36, 16, 27, 6).data;
}
