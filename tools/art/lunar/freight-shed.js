// A through shed on the two crane outriggers, two whole grid pitches
// behind the receiving lift. The opening leads to a single reversible conveyor.
import { Shape } from 'three';
import { dark, iron, nickel, ivory, pewter, lamp } from './mechanics.js';
import { rollers } from './roller-bed.js';

function vault(width, rise) {
	const form = new Shape();
	form.moveTo(-width, 0);
	form.bezierCurveTo(-width + 5, rise * 1.33, width - 5, rise * 1.33, width, 0);
	form.closePath();
	return form;
}

export function freightShed(m, opening) {
	const { block, post, profile, shaft, box } = m;
	const red = 0xa64337, oxblood = 0x702e2a, cream = 0xead5ac;
	const center = -48 * Math.SQRT2;
	// A dark throat and a sliding steel curtain behind the enamel jambs.
	block(center, 0, 3, 35, 66, 7, iron);
	block(center, 0, 10, 33, 65, 20, oxblood);
	block(center, 0, 30, 36, 67, 3, nickel);
	block(-81, 0, 32, 8, 64, 35, dark);
	for (const side of [-1, 1]) {
		block(center, side * 29, 32, 34, 8, 34, red);
		block(-51, side * 26, 32, 5, 3.5, 34, ivory);
		block(center, side * 32, 12, 31, 3, 5, cream);
		for (let i = -1; i <= 1; i++) {
			block(center + i * 9, side * 33, 45, 8, 1.5, 12, iron);
			box(center + i * 9, side * 34, 47, 6, 1, 7, lamp(0x96bcc1));
		}
	}
	rollers(m, -69, 0, 34, 4, 17);
	const bottom = 33 + opening * 31;
	if (opening < 1) {
		block(-55, 0, bottom, 3, 50, 65 - bottom, pewter);
		for (let y = bottom + 3; y < 64; y += 5) block(-53, 0, y, 1, 50, 1.5, iron);
	}
	block(-52, 0, bottom, 4, 50, 2, nickel);
	block(-52, 0, 65, 7, 65, 4, cream);
	// A strapped, rolled roof, with a lit transom under the eave.
	profile(vault(35, 14), -86, 0, 68, 38, red, true);
	for (const x of [-86, -74, -61, -50]) profile(vault(36, 15), x, 0, 68, 2, x === -50 ? cream : oxblood, true);
	profile(vault(27, 10), -47, 0, 68, 1, iron, true);
	for (let i = -2; i <= 2; i++) {
		const height = 6 - Math.abs(i) * 1.6;
		box(-45.8, 8 * i, 69, 1, 6, height, lamp(opening ? 0xffdf98 : 0x86afb6));
	}
	shaft(-50, 0, 64, 2.8, 48, iron);
	// Shade the transom so a bright nickel rim stays legible behind it.
	block(-48, 0, 62, 5, 49, 5, dark);
	// Two real conduits couple the drum pedestal to the sorting floor.
	for (const z of [-12, 12]) {
		shaft(-92, z, 15, 3, 20, iron, true);
		shaft(-88, z, 15, 4, 3, nickel, true);
	}
	for (const x of [-80, -56]) post(x, 32, 33, 1.6, 30, nickel);
}
