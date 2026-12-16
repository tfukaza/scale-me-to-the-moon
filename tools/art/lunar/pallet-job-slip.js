// A sprung ticket holder fits the centre of the six-nest carrier and a
// single inspection well. Ink is part of the model. Its colour and outline
// both identify the stamp after projection onto the native grid.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const ink = {
	ID: 0x253e62,
	Queued: 0x6c4832,
	Running: 0x185e96,
	Completed: 0x176346,
	Failed: 0xa0282b,
};
const axis = new T.Vector3(0, 1, 0);
const yaw = Math.PI / 4;

// The front lies on a plane just clear of the stock. Recess the two
// pin holes in the print and leave the bottom clear for the spring jaw.
function imprint(m, state) {
	const dye = lamp(ink[state]);
	const rect = (u, y, width, height, d) => m.box(u, d, y, width, 0.15, height, dye);
	function print(points) {
		const path = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
		path.closePath();
		m.part(new T.ShapeGeometry(path), 0, 0.92, 18.5, dye);
	}
	switch (state) {
		case 'ID':
			for (const side of [-1, 1]) {
				rect(side * 3, 10, 2.65, 16.5, 0.95);
				rect(0, 17 + side * 3.5, 14, 3, 1.15);
			}
			break;
		case 'Queued':
			print([
				[-7, 9],
				[7, 9],
				[7, 6],
				[2, 0],
				[7, -6],
				[7, -9],
				[-7, -9],
				[-7, -6],
				[-2, 0],
				[-7, 6],
			]);
			break;
		case 'Running':
			print([
				[-5, 9],
				[7, 0],
				[-5, -9],
			]);
			break;
		case 'Completed':
			print([
				[-8, 0],
				[-5, 3.5],
				[-2, -1],
				[5, 8],
				[8, 5],
				[-2, -8.5],
			]);
			break;
		case 'Failed':
			print([
				[-7, 5],
				[-4, 9],
				[0, 3.5],
				[4, 9],
				[7, 5],
				[3, 0],
				[7, -5],
				[4, -9],
				[0, -3.5],
				[-4, -9],
				[-7, -5],
				[-3, 0],
			]);
			break;
		default:
			throw Error('Unknown stamp ' + state);
	}
}

function reader(m) {
	// Long edges are parallel to the receiving deck. The pivoted head
	// faces the viewer, just like the two index spindles at the desk.
	m.block(0, 0, 0, 19, 19, 2.4, iron);
	m.post(0, 0, 2.4, 10, 1.3, pewter);
	m.post(0, 0, 3.7, 8.5, 1, dark);
	const pivot = m.block(0, 0, 4.7, 24, 6.4, 2.6, iron);
	pivot.rotation.y = yaw;
}

export function jobFrame(state, reverse, paperOnly = false) {
	return releaseFrame(
		(m, next, move, scene) => {
			const base = next();
			if (!paperOnly) reader(m);
			const front = next();
			if (state !== 'Empty') {
				m.block(0, -0.8, 6, 21.6, 1.6, 27.8, dark);
				m.box(0, 0.4, 6, 20, 0.8, 26.8, lamp(0xf3ead5));
				for (const s of [-1, 1]) m.block(s * 7, 0.95, 29, 2, 0.25, 2, iron);
				imprint(m, state);
			}
			// The metal jaw overlaps the foot of the paper in depth.
			// An empty lookup trips the red stop and raises no ticket.
			if (!paperOnly) {
				for (const s of [-1, 1]) {
					m.block(11.1 * s, 0, 5.6, 2.7, 7.5, 4.5, pewter);
					m.block(11.1 * s, 0.44, 9.6, 2.1, 5.2, 1.6, nickel);
				}
				m.block(0, 2.2, 5.7, 19.4, 1.6, 2.7, pewter);
				m.block(0, 3.1, 7.5, 18, 0.7, 1.2, nickel);
				if (state === 'Empty') {
					m.block(0, 0, 7.3, 19, 3.4, 9, 0x983932);
					m.box(0, 1.9, 12, 12, 0.6, 2.2, lamp(0xffdad0));
				}
			}
			for (let n = base; n < scene.children.length; n++) {
				const mesh = scene.children[n];
				if (n >= front) {
					mesh.position.applyAxisAngle(axis, yaw);
					mesh.rotateOnWorldAxis(axis, yaw);
				}
				mesh.renderOrder = reverse ? scene.children.length - n : n;
			}
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
