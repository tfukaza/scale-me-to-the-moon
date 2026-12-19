// The service crane shares its steelwork and articulated derrick with the studio.
import * as T from 'three';
import { crane } from './crane.js';
import { bearing, opticalRun, strand, toDeck } from './crane-rig.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

const up = new T.Vector3(0, 1, 0);
const pivot = -3 * 24 * Math.SQRT2;
// One jacket clipped to the top flange. Its exposed core runs from the
// adapter bushing into the stationary collar below the slewing ring.
const feeder = [[-24, 0, 11], [-34, 0, 11], [pivot + 34, 0, 11], [pivot + 18, 0, 11]];
function mount({ block, post, strut, tube, pipe }) {
	const end = pivot - 12, length = -end, mid = end / 2;
	block(mid, 0, -7, length, 23, 3, iron);
	block(mid, 0, -4, length, 6, 10, 0x763a38);
	block(mid, 0, 5, length, 23, 3, pewter);
	for (const x of [pivot + 18, -39]) block(x, 0, -4, 3, 20, 10, iron);
	post(pivot, 0, 5, 22, 4, iron);
	tube(feeder, 4.6, dark);
	tube(feeder.map(([x, z, h]) => [x, z, h + 1]), 3.6, pewter);
	tube(feeder.map(([x, z, h]) => [x, z, h + 3]), 2.1, 0x174757);
	pipe(feeder.map(([x, z, h]) => [x, z + 2, h + 4]), 1.1, lamp(0x64bdbf));
	for (const x of [-31, pivot + 23]) {
		strut([x, 0, 11], [x + 4, 0, 11], 5.8, nickel);
		strut([x, 0, 11], [x + 2, 0, 11], 6, 0xd7974b);
	}
	// A low two-tile patch box. Jacks seat in the dark perimeter band.
	block(0, 0, 0, 68, 68, 2, iron);
	block(0, 0, 2, 66, 66, 6, dark);
	block(0, 0, 8, 67, 67, 2, nickel);
	block(0, 0, 10, 62, 62, 3, iron);
	block(0, 0, 13, 48, 40, 6, 0x763a38);
	block(0, 0, 19, 49, 41, 2, 0xb95241);
	block(0, 0, 21, 43, 36, 1, iron);
	for (const x of [-27, 27]) for (const z of [-27, 27]) post(x, z, 13, 2, 2, nickel);
	for (let x = 0; x <= 14; x += 5) block(x, 0, 22, 2, 24, 1, dark);
	block(-11, 0, 22, 11, 24, 1, nickel);
	block(-11, 0, 23, 9, 22, 1, dark);
	pipe([[-11, -8, 24], [-11, 8, 24]], 1.5, lamp(0x559eae));
}
export function modem(pose, turn = 0) {
	const span = 103, ratio = 0.65;
	const foot = new T.Vector3(pivot, 9 - 12 * ratio, 0);
	const angle = -turn * Math.PI / 2;
	const [width, height, ox, oy] = turn ? [408, 356, 204, 176] : [296, 196, 224, 152];
	function optics(p) {
		p = toDeck(p.clone(), pose).multiplyScalar(ratio).add(foot).applyAxisAngle(up, angle);
		return projectPoint(p.x, p.z, p.y);
	}
	const data = releaseFrame(
		(m, count, _move, scene) => {
			const first = count();
			mount(m);
			const start = count();
			crane(m, pose, undefined, span, true);
			for (let i = start; i < count(); i++) {
				const mesh = scene.children[i];
				mesh.position.multiplyScalar(ratio).applyAxisAngle(up, bearing(pose)).add(foot);
				mesh.rotateOnWorldAxis(up, bearing(pose));
				mesh.scale.multiplyScalar(ratio);
			}
			for (let i = first; turn && i < count(); i++) {
				const mesh = scene.children[i];
				mesh.position.applyAxisAngle(up, angle);
				mesh.rotateOnWorldAxis(up, angle);
			}
		},
		width, height, ox, oy, 6,
	).data;
	const fibers = [-1, 1].map(side => strand(opticalRun(pose, side, span, true), 3.7));
	// Below the pulley the fiber is vertical. Cut the rotated image at
	// that section so the suspended strand stays behind the solid deck.
	const cut = turn ? Math.max(...fibers.map(line => optics(line.points[46])[1])) : -54;
	const paths = fibers.map(line => {
		const path = [];
		for (const point of line.getSpacedPoints(155)) {
			const [x, y] = optics(point);
			path.push(x, y);
			if (y >= cut + 86) break;
		}
		return path;
	});
	const axes = paths.map(path => path.at(-2));
	const left = ox + Math.min(...axes) - 5;
	const right = ox + Math.max(...axes) + 6;
	return { data, paths, ox, oy, cut: cut + oy, left, right,
		feeder: feeder.map(([x, z, h]) => {
			const p = new T.Vector3(x, h + 4, z + 2).applyAxisAngle(up, angle);
			return projectPoint(p.x, p.z, p.y);
		}) };
}
