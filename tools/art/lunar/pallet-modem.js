// The release crane shares its steelwork, articulated derrick and optical
// pair with the workshop. Shorter jibs shed complete truss bays in 3D.
import * as T from 'three';
import { crane } from './crane.js';
import { bearing, opticalRun, strand, toDeck } from './crane-rig.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { iron, pewter, nickel } from './mechanics.js';

const up = new T.Vector3(0, 1, 0);
const foot = new T.Vector3(-50, 2, -39);

function quay({ block, shaft, strut }) {
	// Two beams carry the capstan out beyond the printer. The anchor ends
	// are behind the first row of nests, on the same fibre plinth.
	for (const z of [-53, -26]) {
		block(-33, z, -5, 80, 7, 10, iron);
		block(-33, z, 3, 80, 8, 2, pewter);
		strut([-66, z, -2], [-27, z + 18, -12], 2.5, iron);
	}
	block(-49, -39, 3, 49, 46, 4, 0x703638);
	block(-49, -39, 7, 48, 45, 2, pewter);
	for (const x of [-69, -29]) shaft(x, -15.6, 5, 1.3, 1.2, nickel);
}

export function modem(span, ratio, pose) {
	const data = releaseFrame(
		(m, count, _move, scene) => {
			quay(m);
			const start = count();
			crane(m, pose, undefined, span);
			for (let i = start; i < count(); i++) {
				const mesh = scene.children[i];
				mesh.position.multiplyScalar(ratio).applyAxisAngle(up, bearing(pose)).add(foot);
				mesh.rotateOnWorldAxis(up, bearing(pose));
				mesh.scale.multiplyScalar(ratio);
			}
		},
		288,
		204,
		200,
		156,
		6,
	).data;
	const paths = [-1, 1].map((side) => {
		const path = [];
		for (const point of strand(opticalRun(pose, side, span), 3.7).getSpacedPoints(155)) {
			const p = toDeck(point, pose).multiplyScalar(ratio).add(foot);
			const [x, y] = projectPoint(p.x, p.z, p.y);
			path.push(x, y);
			if (y >= 26) break;
		}
		return path;
	});
	return { data, paths };
}
