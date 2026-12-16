// The order receiver is a hydraulic test stand. Its six nests travel on the
// carriage. Register each nest directly against the workshop camera, including
// the vertical translation, to avoid a second rounding at the foundation.
import { projectPoint } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

const holds = [-21, 0, 21].map((z) => [52, z, 17]);
const pitch = Math.SQRT1_2;
const slope = 14 / 24;
const up = Math.sqrt(1 - slope * slope);
const wells = [
	[-23, -11],
	[0, -11],
	[-23, 11],
	[23, -11],
	[0, 11],
	[23, 11],
];
wells.sort(([x, z], [a, b]) => x + z - a - b);
const enamel = 0x774044,
	rim = 0xadbbb5,
	cast = 0x514544;
// Recess the printer and its proof slot between the two lift guides.
// The rear cross member meets the crane outrigger behind the staging deck.
function printer({ block, shaft, box }, step, fault) {
	block(0, 0, 0, 84, 72, 4, iron);
	block(0, 0, 4, 82, 70, 11, cast);
	block(0, 0, 15, 84, 70, 2, pewter);
	for (const s of [-1, 1]) {
		block(39 * s, 0, 5, 5, 66, 9, enamel);
		for (let k = -4; k <= 4; k++) block(42 * s, k * 5, 7, 1, 2, 6, dark);
		for (const z of [-29, 29]) block(s * 38, z, 1, 9, 10, 16, cast);
	}
	block(-18, 36, 4, 28, 5, 11, enamel);
	shaft(-17, 39, 9, 5, 3, nickel);
	shaft(-17, 41, 9, 3.8, 1, dark);
	box(-17, 42, 8, 1, 1, 4, lamp(rim)).rotation.z = 1 - step * 2;
	block(13, 36, 4, 29, 5, 11, pewter);
	block(13, 39, 7, 23, 1, 5, dark);
	if (step > 0) {
		const h = 1 + step * 9;
		block(13, 40, 10 - h, 17, 1, h, 0xe2dfd1);
		for (let j = 3; j < h; j += 3) box(13, 40.65, 10 - j, 10, 0.45, 1.3, iron);
	}
	block(13, 40, 12, 28, 3, 3, cast);
	box(13, 41.7, 12, 16, 1, 2, step === 0 ? dark : lamp(fault ? 0xf15d54 : 0x9bdfbf));
}
function stand(m, lift, fault, fixed) {
	const { block, post, shaft } = m;
	printer(m, fixed ? 1.75 * lift : lift, fault);
	// A serializer bolts to the rails. Save receipts use the printer only.
	if (fixed) lift = 0;
	// Three shallow pigeonholes hold the matching request counterfoils
	// until the customer receives a reply. Their feet key into the plinth.
	for (const [x, z, h] of holds) {
		block(x - 4, z, 3, 17, 15, 9, cast);
		block(x, z, 12, 20, 20, 3, pewter);
		block(x, z, 15, 18, 18, 2, dark);
		for (const side of [-1, 1]) block(x, z + side * 9, h, 19, 2, 2, nickel);
	}
	// The tall lip behind the first two nests silhouettes the raised
	// parts against blue steel instead of the red crane counterweight.
	block(0, -25, 30 + 18 * lift, 63, 3, 14, iron);
	block(0, -25, 44 + 18 * lift, 63, 3, 1.2, nickel);
	const h = 30 + 18 * lift;
	for (const s of [-1, 1]) {
		// The piston runs inside the fixed guide, anchored to the moving tray.
		for (const t of [-1, 1]) {
			post(s * 29, t * 22, 16, 6, 8, cast);
			post(s * 29, t * 22, 24, 5, 2, nickel);
			post(s * 29, t * 22, 25, 3.5, h - 24, pewter);
			post(s * 29, t * 22, h - 4, 5, 4, iron);
		}
		// Rails bolt into the rear corners. Moving collars overlap the rails.
		post(s * 35, -29, 17, 4, 38, iron);
		post(s * 35, -29, 55, 5, 3, rim);
		post(s * 35, -29, 58, 4, 3, enamel);
		post(s * 35, -29, h - 5, 6, 8, pewter);
	}
	block(0, 0, h - 6, 72, 48, 5, iron);
	block(0, 0, h - 1, 78, 52, 2, pewter);
	for (const [x, z] of wells) {
		block(x, z, h + 1, 22, 21, 2, rim);
		block(x, z, h + 3, 20, 19, 1, dark);
		for (const j of [-6, -2, 2, 6]) shaft(x + j, z, h + 4, 1.25, 17, pewter);
	}
	for (const s of [-1, 1]) {
		block(s * 37, 0, h - 3, 5, 55, 8, cast);
		block(s * 37, 0, h + 5, 5, 55, 2, nickel);
		block(0, s * 25, h - 3, 71, 4, 7, enamel);
		block(0, s * 25, h + 4, 71, 4, 1.4, nickel);
		for (const t of [-1, 1]) post(s * 37, t * 23, h + 7, 1.6, 1, dark);
	}
	return wells.map(([x, z]) => [
		Math.round((x - z) * pitch),
		Math.round((x + z) * pitch * slope - (h + 4) * up),
	]);
}
export function uplink(step, fault, fixed = false) {
	const lift = [0, 0.12, 0.36, 0.66, 0.91, 1][step];
	const { data, vent: nests } = releaseFrame((m) => stand(m, lift, fault, fixed), 160, 176, 80, 122, 6);
	return { data, nests, holds: holds.map((p) => projectPoint(...p)) };
}

// Interchangeable serializer cassette, keyed to the two lift guides. Slots
// advance diagonally towards the jack. The three counterfoil pockets stay
// outside the lift, so a printed claim never occupies a sending position.
export function cassette(count) {
	const { data, vent: bays } = releaseFrame(({ block, shaft, post }) => {
		const positions = [];
		block(0, 0, 34, 69, 47, 3, iron);
		for (const z of [-11, 11]) {
			for (let i = 0; i < 4; i++) {
				const x = 17 * (i - 1.5);
				const open = count === 8 || (z > 0 && (count === 4 || Math.abs(x) < 10));
				if (open) {
					block(x, z, 37, 16, 21, 1, dark);
					for (const u of [-5, 0, 5]) shaft(x + u, z, 38, 1.45, 17, pewter);
					block(x, z + 9.5, 38, 13, 1.5, 2, rim);
					positions.push([x, z, 40]);
				} else {
					block(x, z, 37, 16.5, 21, 2, cast);
					block(x, z, 39, 15, 20, 1, pewter);
					for (const u of [-3, 0, 3]) block(x + u, z, 40, 1.5, 10, 1, iron);
					for (const t of [-1, 1]) post(x + t * 5, z + t * 8, 40, 1, 1, nickel);
				}
			}
		}
		return positions.sort(([x, z], [a, b]) => x + z - a - b).map((p) => projectPoint(...p));
	}, 160, 176, 80, 122, 6);
	return { data, bays };
}

// A shallow two-part receiving drawer bolts onto the unused front-left
// corner. Its right cheek stops before the paper chute. The socket and
// cargo use the same projected centre, independent of the raised cassette.
export function landing() {
	const { data, vent: bays } = releaseFrame(({ block, shaft, post }) => {
		block(-16, 48, 1, 53, 22, 4, cast);
		block(-16, 58, 4, 56, 25, 3, iron);
		block(-16, 58, 7, 56, 25, 2, pewter);
		for (const z of [46, 70]) block(-16, z, 8, 56, 2, 3, enamel);
		const wells = [-30, -2];
		for (const x of wells) {
			block(x, 58, 9, 24, 20, 1, dark);
			for (const u of [-8, -4, 0, 4, 8]) shaft(x + u, 58, 10, 1.2, 17, pewter);
			for (const z of [47, 69]) block(x, z, 10, 16, 2, 2, rim);
		}
		for (const x of [-43, -16, 11]) {
			block(x, 58, 9, 2, 24, 3, cast);
			for (const z of [47, 69]) post(x, z, 12, 1.25, 1, nickel);
		}
		return wells.map((x) => projectPoint(x, 58, 11));
	}, 184, 176, 92, 122, 6);
	return { data, bays };
}
