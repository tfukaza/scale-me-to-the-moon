// The order receiver is a hydraulic test stand. Its six nests travel on the
// carriage. Register each nest directly against the workshop camera, including
// the vertical translation, to avoid a second rounding at the foundation.
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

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
function printer({ block, shaft, post, box }, step, fault) {
	// Cast plinth, filleted feet, switch housing and removable service covers.
	block(0, 0, 0, 84, 72, 6, iron);
	block(0, 0, 6, 82, 70, 3, pewter);
	block(0, 0, 9, 78, 66, 26, dark);
	block(0, 0, 35, 82, 70, 3, pewter);
	block(0, 0, 38, 80, 68, 2, iron);
	for (const s of [-1, 1]) {
		for (const t of [-1, 1]) {
			block(s * 37, t * 31, 1, 10, 10, 36, cast);
			block(s * 37, t * 31, 12, 11, 11, 19, enamel);
			post(s * 37, t * 31, 40, 3, 2, pewter);
		}
		block(39 * s, 0, 11, 3, 49, 21, cast);
		for (let v = -3; v <= 3; v++) {
			block(41 * s, v * 6, 15, 1, 3.5, 13, dark);
			block(41.5 * s, v * 6, 15, 1.2, 1.1, 13, pewter);
		}
	}
	// The card passes behind the printer lip. A bad return trips the stop
	// above the slot. No success lamp or paper is left on the idle pose.
	block(-17, 34, 11, 25, 4, 21, enamel);
	shaft(-17, 37, 22, 8, 3, nickel);
	shaft(-17, 39, 22, 6.5, 1, dark);
	const needle = box(-17, 40, 21, 2, 1, 6, lamp(0xc9d4c9));
	needle.rotation.z = 1 - step * 2;
	block(12, 34, 11, 31, 4, 21, pewter);
	block(12, 36, 21, 25, 2, 8, dark);
	shaft(12, 37, 27, 2, 24, iron, true);
	if (step > 0) {
		const h = 2 + step * 15;
		block(12, 37.5, 25 - h, 18, 1, h, 0xe2dfd1);
		for (let j = 4; j < h; j += 3) box(11, 38.1, 25 - j, j === 4 ? 12 : 9, 0.4, 1.4, iron);
	}
	block(12, 38, 28, 26, 3, 3, cast);
	block(12, 39.8, 28, 16, 1.2, 2.6, step === 0 ? dark : lamp(fault ? 0xf15d54 : 0x9bdfbf));
}
function stand(m, lift, fault) {
	const { block, post, shaft } = m;
	printer(m, lift, fault);
	const h = 54 + 22 * lift;
	for (const s of [-1, 1]) {
		// The piston runs inside the fixed guide, anchored to the moving tray.
		for (const t of [-1, 1]) {
			post(s * 29, t * 22, 39, 6, 9, cast);
			post(s * 29, t * 22, 48, 5, 2, nickel);
			post(s * 29, t * 22, 49, 3.5, h - 48, pewter);
			post(s * 29, t * 22, h - 4, 5, 4, iron);
		}
		// Rails bolt into the rear corners. Moving collars overlap the rails.
		post(s * 35, -29, 40, 4, 43, iron);
		post(s * 35, -29, 82, 5, 3, rim);
		post(s * 35, -29, 85, 4, 3, enamel);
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
export function uplink(step, fault) {
	const lift = [0, 0.12, 0.36, 0.66, 0.91, 1][step];
	const { data, vent: nests } = releaseFrame((m) => stand(m, lift, fault), 160, 176, 80, 122, 6);
	return { data, nests };
}
