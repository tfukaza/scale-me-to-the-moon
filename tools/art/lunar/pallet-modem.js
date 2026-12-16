// The release crane shares its steelwork, articulated derrick and optical
// pair with the workshop. Shorter jibs shed complete truss bays in 3D.
import * as T from 'three';
import { crane } from './crane.js';
import { bearing, opticalRun, strand, toDeck } from './crane-rig.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { iron, pewter, nickel } from './mechanics.js';

const up = new T.Vector3(0, 1, 0);
const halfTile = 12 * Math.SQRT2;

function quay({ block, post, strut }, { x, z }, ratio) {
	// The printer fills the three-tile plinth. Two braced I-beams
	// cantilever the turntable past the north-west face of that plinth.
	const rim = Math.ceil(32 * ratio) + 2;
	const end = x - rim + 6;
	const root = -34;
	for (const side of [-1, 1]) {
		const rail = z + side * (rim - 8);
		const mid = (end + root) / 2;
		block(mid, rail, -9, root - end, 9, 2, iron);
		block(mid, rail, -7, root - end, 5, 8, 0x56373a);
		block(mid, rail, 1, root - end, 9, 2, pewter);
		strut([x + 4, rail, -8], [-50, rail, -17], 2.4, iron);
		block(-50, rail, -18, 7, 10, 10, iron);
		post(-48, rail, 3, 2, 1.4, nickel);
	}
	block(x, z, 3, 2 * rim, 2 * rim, 4, 0x703638);
	block(x, z, 7, 2 * rim - 1, 2 * rim - 1, 2, pewter);
	for (const dx of [-1, 1]) for (const dz of [-1, 1])
		post(x + dx * (rim - 3), z + dz * (rim - 3), 9, 1.5, 1.3, nickel);
}

export function modem(span, ratio, u, v, pose) {
	// The foot starts twelve model units below the bottom of its bearing.
	const foot = new T.Vector3(u * halfTile, 9 - 12 * ratio, v * halfTile);
	const data = releaseFrame(
		(m, count, _move, scene) => {
			quay(m, foot, ratio);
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
	return { data, paths, mount: projectPoint(foot.x, foot.z, 0) };
}
