// Two visible records in the existing stacker crane. On the service wall
// each pocket gets two sunk dials, one for its address and one for its edition.
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, lamp, panel } from './mechanics.js';

const brass = 0xd5973a, gold = 0xffc366, navy = 0x1f3348, blue = 0x44688b;
const heights = [86, 59];
const columns = [18, -15];
const left = -47, front = 29;

export function registerMounts() {
	return heights.map((y) => columns.map((z) => projectPoint(51, z, y)));
}

function register({ block, shaft, profile }) {
	// Hang the dials on an extended steel bracket above the copy escapement.
	block(43, 1, 43, 7, 69, 57, navy);
	profile(panel(0, 0, 71, 58, 4), 46, 1, 72, 1.5, pewter, true);
	profile(panel(0, 0, 68, 55, 3), 48, 1, 72, 1.1, blue, true);
	for (const y of heights) {
		for (const z of columns) {
			profile(panel(0, 0, 32, 26, 3), 49.2, z, y, 1.3, nickel, true);
			profile(panel(0, 0, 30, 24, 2), 50.6, z, y, 1.2, 0x0c151a, true);
		}
		for (const h of [-8, 8]) shaft(46.2, 36.8, y + h, 1.35, 1.4, nickel);
	}
}

// A brass key fits a hexagonal interlock over the left-hand rail. Transfer
// the key only when the measured lease or the actual write authority changes.
function socket({ block, post, shaft, ring, box }, mode) {
	const x = left, z = front;
	block(-41, z, 50, 10, 14, 19, iron);
	post(x, z, 49, 8, 4, dark);
	post(x, z, 52, 10, 4, pewter);
	post(x, z, 56, 9, 14, navy);
	for (const h of [56, 64]) post(x, z, h, 9.7, 2, nickel);
	post(x, z, 69, 10, 3, iron);
	post(x, z, 72, 8.5, 2.5, pewter);
	post(x, z, 74, 6, 1, dark);
	shaft(x, z + 8.8, 61, 3, 2.2, pewter);
	box(x, z + 10, 59, 4, 1.1, 4, mode ? lamp(mode === 1 ? 0xffda77 : 0xff5932) : lamp(0x2a3339));
	if (!mode) return;
	// A high round bow, deep-cut bit and milled edges keep the silhouette
	// readable at the same distance as the elephant and moving pallet.
	const edge = mode === 1 ? gold : 0xff6443;
	block(x, z, 74.7, 5, 5, 20, brass);
	block(x + 0.8, z + 2.6, 75, 2.4, 0.8, 20, edge);
	for (const h of [78, 85]) block(x + 5.5, z, h, 7, 4, 4, edge);
	ring(x, z, 102, 9.5, 3.2, brass, 'z');
	ring(x, z + 2.1, 102, 9.5, 1.6, edge, 'z');
}

export function registerFrame(kind, index, reverse = false) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (kind === 'switch') socket(m, index);
		else register(m);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
