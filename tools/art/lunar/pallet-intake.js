// A three-pocket collator fits the free left rim of the Node.js pedestal.
// The left ejector uses a separate exit so a refusal can't cover a waiting file.
import * as T from 'three';
import { paper } from './pallet-receipts.js';
import { skid } from './pallet.js';
import { projectPoint } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { finish } from './clockwork.js';

const enamel = 0x38463f,
	green = 0x52675a,
	trim = 0x978f84;
// Parallel to the foundation. Project the gate and tray centres with the
// same camera that bakes the moving pieces.
function point(u, d, h) {
	return [u + 5, 43 + d, h];
}
function face(m, u, d, h, w, depth, height, paint) {
	m.box(...point(u, d, h), w, depth, height, typeof paint === 'number' ? finish(paint) : paint);
}
export function ejector() {
	return projectPoint(...point(-36, -2, 14));
}
const seats = [18, 0, -18];
export function mounts() {
	return seats.map((u) => projectPoint(...point(u, 0, 15)));
}
function bed(m) {
	// The steel saddle meets the concrete. The carriage is recessed below the rail.
	face(m, 0, -2, -3, 58, 20, 4, iron);
	face(m, 0, -1, 1, 56, 18, 11, enamel);
	face(m, 0, -1, 12, 56, 18, 2, pewter);
	face(m, 0, 0, 14, 55, 17, 1, dark);
	face(m, 0, -8, 14, 58, 3, 6, green);
	face(m, 0, -8, 20, 58, 3, 1, nickel);
	for (const u of seats) {
		face(m, u, 0, 15, 16, 10, 1, iron);
		face(m, u, 0, 16, 14, 5, 1, dark);
		// Steel runners stay bolted to the rack even when the bay is vacant.
		// Their top is six units above the seat registered by mounts().
		for (const x of [-5, 5]) face(m, u + x, 0, 16, 3, 12, 5, iron);
	}
	for (const u of [-27, -9, 9, 27]) {
		face(m, u, 0, 14, 2, 18, 4, nickel);
		face(m, u, 0, 18, 2, 16, 1, pewter);
	}
	for (const x of [-25, 25]) {
		m.strut(point(x, -13, 1), point(x, 6, 12), 2, pewter);
	}
}
function rail(m) {
	face(m, 0, 9, 2, 56, 3, 13, enamel);
	face(m, 0, 9, 14, 57, 4, 4, green);
	face(m, 0, 9, 18, 57, 4, 1, nickel);
	for (const u of seats) {
		face(m, u, 11, 4, 13, 1, 8, iron);
		for (const x of [-4, 0, 4]) face(m, u + x, 12, 5, 1.8, 1, 6, dark);
		face(m, u, 11, 14, 11, 1, 2, trim);
	}
	for (const u of [-27, -9, 9, 27]) face(m, u, 11, 5, 2, 2, 14, pewter);
}
function gate(m, stroke) {
	// The slide punches up from the side casting. Its foot stays behind the collar.
	const rise = (13 * stroke) / 5;
	face(m, -36, -2, -2, 18, 17, 5, iron);
	face(m, -36, -2, 3, 17, 15, 7, enamel);
	face(m, -36, -2, 10, 19, 17, 2, nickel);
	face(m, -36, -2, 12, 17, 11, 1, dark);
	for (const x of [-43, -29]) m.post(...point(x, -2, 10), 1.4, 5 + rise, pewter);
	face(m, -36, -2, 12 + rise, 18, 7, 3, trim);
	face(m, -36, 1, 1 + rise, 16, 3, 12, stroke ? 0xa93732 : iron);
	face(m, -36, 3, 2 + rise, 14, 1, 10, dark);
	if (stroke) {
		for (const sign of [-1, 1])
			m.strut(point(-41, 4, 7 + rise + sign * 4.5), point(-31, 4, 7 + rise - sign * 4.5), 1.7, 0xfe4538);
	}
	face(m, -36, 6, 0, 20, 4, 12, iron);
	face(m, -36, 6, 11, 20, 5, 2, pewter);
	for (const x of [-43, -29]) face(m, x, 9, 3, 3, 2, 6, stroke ? lamp(0xff4532) : nickel);
}

export function intakeFrame(part, step) {
	return releaseFrame(
		(m, head, move, scene) => {
			if (part === 'pallet') {
				// Independent cargo cell. The shared pallet is cast at native
				// resolution for the 16-unit gap between adjacent dividers.
				const start = head();
				skid(m, step, false);
				for (const mesh of scene.children.slice(start)) {
					mesh.scale.multiplyScalar(0.64);
					mesh.position.multiplyScalar(0.64);
					mesh.position.y += 6;
				}
			}
			if (part === 'drop') {
				// The spring tips the punched ticket around its own centre as it falls.
				const start = head(),
					normal = new T.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
				const k = step % 2,
					turn = (Math.floor(step / 2) / 8) * 2.1;
				const center = new T.Vector3(0, 10, 0);
				paper(m, k);
				for (const mesh of scene.children.slice(start)) {
					mesh.position.sub(center).applyAxisAngle(normal, turn).add(center);
					mesh.rotateOnWorldAxis(normal, turn);
				}
			}
			if (part === 'bed') bed(m);
			if (part === 'lip') rail(m);
			if (part === 'gate') gate(m, step);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
