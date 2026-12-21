// Miniatures for the Scenarios desk. Pair each subject with real equipment
// from its scenario under the same lighting and camera.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { loadVaultLogo, postgresVault } from './postgres-vault.js';
import { dark, iron, pewter, nickel, ivory, tau, panel } from './mechanics.js';

const blue = 0x457ba4, navy = 0x274460, ice = 0x8cc9da, mint = 0x90e4bd, teal = 0x338582;
const clay = 0xba5649, red = 0x793536, gold = 0xf3bc65, bronze = 0xbf7853, wood = 0x955237;

// Work in a slightly angled local frame so the player can read each subject
// and still see the handles, spool thickness and fasteners on the right.
function stand(m) {
	const angle = .51, c = Math.cos(angle), s = Math.sin(angle);
	const p = (x, z, y) => [x * c + z * s, z * c - x * s, y];
	const align = mesh => (mesh.rotateOnWorldAxis(new T.Vector3(0, 1, 0), angle), mesh);
	const box = (x, z, y, w, d, h, paint) => align(m.block(...p(x, z, y), w, d, h, paint));
	const post = (x, z, y, r, h, paint) => m.post(...p(x, z, y), r, h, paint);
	const plate = (shape, x, z, y, depth, paint) => align(m.profile(shape, ...p(x, z, y), depth, paint));
	const wheel = (x, z, y, r, d, paint) => align(m.shaft(...p(x, z, y), r, d, paint));
	const hoop = (x, z, y, r, d, paint) => align(m.ring(...p(x, z, y), r, d, paint, 'z'));
	const axle = (x, z, y, r, d, paint) => align(m.shaft(...p(x, z, y), r, d, paint, true));
	const rod = (a, b, r, paint) => m.strut(p(...a), p(...b), r, paint);
	const pipe = (points, r, paint) => m.tube(points.map(a => p(...a)), r, paint);
	for (const [r, y, h, paint] of [[39, 0, 6, dark], [39.5, 3, 2, nickel], [38, 5, 2, iron], [35, 7, 1, pewter]])
		post(0, 0, y, r, h, paint);
	return { box, post, plate, wheel, hoop, axle, rod, pipe };
}
const shape = points => new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
function cap({ box, post, pipe }) {
	for (const [y, tint] of [[8, clay], [18, teal]]) {
		box(0, 0, y, 55, 39, 10, tint);
		box(1, 0, y + 2, 52, 40, 6, ivory);
		box(-26, 0, y, 5, 40, 10, tint);
	}
	post(0, 0, 28, 21, 18, navy);
	post(0, 0, 29, 21.5, 3, gold);
	box(0, 0, 46, 53, 53, 4, dark);
	box(0, 0, 50, 52, 52, 2, blue);
	post(0, 0, 52, 3.5, 3, gold);
	pipe([[0, 0, 53], [26, 6, 53], [30, 8, 48], [30, 8, 35]], 1.7, gold);
	post(30, 8, 31, 3.5, 5, bronze);
	post(30, 8, 20, 4.1, 11, gold);
}
function newspaper({ box, axle }) {
	box(0, 0, 8, 64, 29, 13, iron);
	box(0, 0, 10, 65, 28, 5, teal);
	for (const y of [18, 61]) axle(0, -2, y, 8, 65, pewter);
	box(0, 6, 19, 55, 2, 48, ivory);
	box(0, 7, 56, 48, 2, 7, navy);
	box(-13, 7, 29, 21, 2, 22, bronze);
	for (let i = 0; i < 5; i++) box(13, 7, 30 + i * 5, i ? 20 : 13, 2, 2.5, iron);
	box(0, 7, 24, 46, 2, 2, pewter);
	axle(0, 11, 19, 4, 62, nickel);
}
function junction({ post, plate, wheel }) {
	post(0, 0, 8, 18, 7, iron);
	post(0, 0, 15, 13, 8, bronze);
	post(0, 0, 23, 5, 53, nickel);
	post(0, 0, 76, 6, 4, gold);
	for (const side of [-1, 1]) {
		const y = 47 + side * 13;
		plate(shape([[-25 * side, -9], [18 * side, -9], [18 * side, -13], [35 * side, 0],
			[18 * side, 13], [18 * side, 9], [-25 * side, 9]]), 0, 5, y, 5, side < 0 ? gold : mint);
		wheel(0, 10, y, 2.3, 3, iron);
	}
}
function film({ box, wheel, hoop, axle }) {
	box(0, 0, 8, 49, 28, 8, iron);
	box(0, 0, 16, 40, 23, 28, blue);
	box(0, 12, 24, 31, 2, 8, navy);
	for (const x of [-14, 14]) {
		wheel(x, 0, 54, 14, 16, pewter);
		hoop(x, 8, 54, 13.4, 1.7, nickel);
		for (let i = 0; i < 5; i++) {
			const a = i * tau / 5;
			wheel(x + 7.8 * Math.sin(a), 8, 54 + 7.8 * Math.cos(a), 3.35, 2, dark);
		}
		wheel(x, 9, 54, 3.4, 3, gold);
	}
	axle(24, 0, 30, 7.5, 10, dark);
	axle(30, 0, 30, 10, 6, bronze);
	axle(34, 0, 30, 7, 2, ice);
}
function ticket({ box, plate }) {
	box(0, -8, 8, 47, 20, 50, red);
	box(0, 7, 10, 48, 23, 12, clay);
	for (const x of [-27, 27]) box(x, 7, 8, 7, 26, 23, bronze);
	const slip = panel(0, 0, 58, 31, 2);
	for (let i = -2; i <= 2; i++) slip.holes.push(panel(12, i * 6, 2.5, 4, .6));
	plate(slip, 0, 11, 44, 4, gold);
	plate(shape(Array.from({ length: 10 }, (_, i) => {
		const r = i % 2 ? 5 : 12;
		return [Math.sin(i * tau / 10) * r, Math.cos(i * tau / 10) * r];
	})), -8, 15, 44, 1, clay);
}
function upload({ box, rod, plate }) {
	box(0, 0, 8, 58, 24, 9, teal);
	box(0, 0, 17, 47, 16, 2, dark);
	for (const x of [-27, 27]) rod([x, 0, 17], [x, 0, 28], 3, nickel);
	box(0, -3, 24, 43, 11, 26, navy);
	plate(shape([[-6, 10], [-6, -10], [10, 0]]), 0, 3, 37, 2, ivory);
	plate(shape([[-5, 0], [-5, 13], [-14, 13], [0, 27], [14, 13], [5, 13], [5, 0]]), 0, 0, 51, 5, mint);
}
function recovery({ box, pipe }) {
	pipe([[-15, 0, 40], [-13, 0, 58], [13, 0, 58], [15, 0, 40]], 3, nickel);
	box(0, 0, 8, 55, 32, 29, clay);
	box(0, 0, 37, 55, 33, 5, nickel);
	box(0, 0, 42, 55, 32, 7, red);
	for (const x of [-21, 21]) box(x, 16, 30, 6, 5, 14, iron);
	box(0, 16, 14, 7, 3, 21, ivory);
	box(0, 16, 21, 21, 3, 7, ivory);
}
function receipt({ box, rod, axle }) {
	box(0, 0, 8, 53, 37, 22, teal);
	box(0, 0, 30, 46, 21, 3, dark);
	axle(0, 5, 34, 5, 45, nickel);
	box(0, 0, 32, 34, 2, 40, ivory);
	for (const y of [59, 65]) box(0, 1, y, 26, 1.5, 2.8, pewter);
	rod([-9, 2, 49], [-3, 2, 42], 2.7, teal);
	rod([-3, 2, 42], [9, 2, 54], 2.7, teal);
	for (const x of [9, 16]) box(x, 19, 18, 4, 1, 4, x === 9 ? mint : clay);
}
function search({ box, wheel, hoop, rod }) {
	box(0, 0, 8, 51, 33, 7, blue);
	box(0, 0, 15, 49, 32, 7, ivory);
	rod([4, 9, 37], [23, 9, 18], 5.6, bronze);
	wheel(-9, 5, 50, 15, 4, teal);
	hoop(-9, 9, 50, 18, 4, nickel);
	rod([-19, 10, 50], [-11, 10, 60], 1.8, ice);
}
function auction({ post, rod, axle }) {
	post(-10, 0, 8, 22, 7, wood);
	post(-10, 0, 15, 20, 3, gold);
	post(-10, 0, 18, 20, 5, wood);
	rod([29, 0, 17], [-13, 0, 44], 4.8, bronze);
	axle(29, 0, 17, 6, 5, red);
	rod([-25, 0, 31], [-4, 0, 60], 10, wood);
	for (const t of [0, .83]) rod([-25 + t * 21, 0, 31 + t * 29], [-21 + t * 21, 0, 36 + t * 29], 13.2, gold);
}
function monitor({ box, wheel, rod }, forecast) {
	box(0, 0, 8, 47, 24, 7, pewter);
	box(0, 0, 15, 12, 12, 12, iron);
	box(0, 0, 27, 64, 16, 41, forecast ? navy : teal);
	box(0, 8, 32, 56, 2, 32, dark);
	if (forecast) {
		for (let j = 0; j < 4; j++) box(-19 + j * 13, 10, 34, 8, 2, 7 + j * 6, j < 3 ? mint : gold);
	} else {
		const path = [[-25, 41], [-17, 41], [-17, 55], [-4, 55], [-4, 41], [6, 41], [6, 55], [19, 55], [19, 41], [25, 41]];
		for (let i = 1; i < path.length; i++) {
			const [u, v] = path[i - 1], [x, y] = path[i];
			rod([u, 10, v], [x, 10, y], 1.9, mint);
		}
	}
	wheel(23, 8, 29, 1.6, 2, gold);
}
function ledger({ box, post }) {
	box(-6, 0, 8, 40, 32, 9, wood);
	box(-6, -4, 17, 37, 9, 47, red);
	box(-4, 1, 18, 32, 2, 43, ivory);
	box(-21, 0, 16, 5, 6, 48, bronze);
	for (let i = 0; i < 5; i++) {
		box(-9, 2, 26 + i * 7, 13, 2, 2.6, iron);
		box(5, 2, 26 + i * 7, 6, 2, 2.6, clay);
	}
	for (let i = 0; i < 4; i++) {
		post(19, 10, 8 + 5 * i, 11, 4, gold);
		post(19, 10, 12 + 5 * i, 10, 1, bronze);
	}
}
function stadium({ box, wheel, post }) {
	box(0, 0, 8, 57, 42, 15, blue);
	box(0, 0, 23, 60, 44, 3, ivory);
	box(0, 0, 26, 56, 40, 2, teal);
	box(0, 0, 28, 2, 40, 1, ivory);
	for (const sign of [-1, 1]) {
		post(25 * sign, -18, 20, 2.5, 37, nickel);
		box(25 * sign, -18, 51, 18, 6, 12, iron);
		for (let i = -1; i <= 1; i++) wheel(25 * sign + i * 5, -14, 57, 2, 2, gold);
		box(24 * sign, 0, 28, 9, 16, 1, ivory);
		box(25 * sign, 0, 29, 7, 12, 1, teal);
	}
}
function frames({ box, plate }) {
	for (let j = 0; j < 3; j++) {
		box(-7 + j * 7, -12 + j * 12, 35 - 10 * j, 46, 5, 34, [bronze, nickel, blue][j]);
		box(-7 + j * 7, -9 + j * 12, 38 - 10 * j, 40, 1, 28, navy);
	}
	plate(shape([[-6, 10], [-6, -10], [10, 0]]), 7, 16, 32, 2, ivory);
	box(0, 7, 8, 53, 20, 8, iron);
}
function migration({ box, wheel, plate }) {
	for (const y of [8, 19]) {
		box(0, 0, y, 50, 24, 10, iron);
		box(0, 13, y + 2, 42, 2, 6, teal);
	}
	for (const [x, y, r] of [[-17, 53, 12], [0, 59, 16], [18, 53, 10]])
		wheel(x, 0, y, r, 13, ice);
	box(0, 0, 41, 38, 13, 16, ice);
	plate(shape([[-5, 0], [-5, 13], [-14, 13], [0, 27], [14, 13], [5, 13], [5, 0]]), 0, 14, 27, 5, gold);
}

function marketplace({box,post}) {
 box(0,0,8,49,31,18,wood);
 box(0,0,26,52,35,3,bronze);
 for(const x of [-22,22])post(x,-7,29,2,26,wood);
 for(let i=0;i<7;i++){
  const x=(i-3)*8, color=i%2?ivory:clay;
  box(x,-3,54,8,31,5,color);
  box(x,15,50,8,9,6,color);
  box(x,19,44,8,3,7,color);
 }
 for(const [i,color] of [teal,gold,clay].entries()){
  box((i-1)*15,4,29,12,16,9,color);
  box((i-1)*15,4,29,3,17,10,ivory);
 }
}

function parcel({ box, plate }) {
	// A taped carton with a printed label and a raised return arrow.
	box(0, 0, 8, 51, 38, 32, bronze);
	box(0, 0, 39, 53, 40, 4, gold);
	box(0, 0, 8, 10, 41, 36, wood);
	box(0, 0, 43, 8, 41, 2, ivory);
	box(-10, 21, 15, 23, 2, 18, ivory);
	for (const x of [-18, -15, -10, -8, -4]) box(x, 22, 18, 1.5, 1, 7, dark);
	box(-12, 22, 28, 14, 1, 2, navy);
	plate(shape([[-25, 12], [-6, 26], [-6, 18], [13, 18], [22, 10], [22, -1],
		[12, -1], [12, 5], [9, 8], [-6, 8], [-6, 0]]), 0, 1, 45, 8, teal);
}

const exhibits = {
	parcel,
 marketplace,
	'workshop-cap': cap, newspaper, junction, film, ticket, upload, recovery,
	acknowledgement: receipt, search, auction, waves: m => monitor(m, false), ledger,
	stadium, frames, forecast: m => monitor(m, true), migration,
};

// The cap, each campaign subject and each machine are baked exactly once.
// Each card pairs two cells, side by side on wide screens and stacked on phones.
export async function exhibit(id, family) {
	if (id === 'postgresql') await loadVaultLogo();
	const build = family && (await import('./' + family + '.js'))[family];
	return releaseFrame((m, first, _move, scene) => {
		if (id === 'postgresql') {
			const start = first();
			postgresVault(m);
			const miniature = new T.Group();
			miniature.add(...scene.children.slice(start));
			miniature.scale.setScalar(.8);
			scene.add(miniature);
			return;
		}
		if (!build) return exhibits[id](stand(m));
		m.plate(69, 0, dark, 6);
		m.plate(70, 3, nickel);
		build(m, id, { state: 'idle', phase: 0, frame: 0, shake: 0, idle: 0, stroke: 0 }, 1);
	}, 120, 140, 60, 94, 6).data;
}
