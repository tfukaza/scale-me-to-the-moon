// Two opposed jaws meet across a tile boundary, recessed into the side
// cheeks of the tools. The centre is physically open for 24 model units.
import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';
import { atAxis } from './pallet-cutaway.js';

const iron = 0x293239,
	steel = 0x6f7f85,
	nickel = 0xcad5d0;
const lights = [lamp(0x6dac98), lamp(0x9cfff0), lamp(0xff7076)];

function latch({ box, post, shaft }, side, state) {
	// Coordinates are relative to the shared cargo contact, h = 18.
	const v = side * 17.25;
	const blocked = state === 2;
	const inset = lights[state];
	box(0, v, -2.25, 15.5, 9, 4.75, iron);
	box(0, v, 2.5, 15, 8.5, 1.5, steel);
	// Split ferrules sit just below the lids of the existing raised
	// cheek blocks. A keyed bridge slides home between them.
	for (const s of [-1, 1]) {
		box(s * 6, v, 4, 3.4, 9.25, 3, nickel);
		post(s * 6, v, 7, 1.1, 0.6, iron);
		shaft(s * 6, side * 21.5, 1, 1.5, 1.8, steel);
		box(s * (blocked ? 3 : 2), v, 4, blocked ? 2.5 : 4, 6.5, 1.2, iron);
	}
	if (blocked) {
		// An open pair of red tips preserves the break in the joint.
		for (const s of [-1, 1]) box(s * 3, v, 5.2, 2.4, 6, 1.5, inset);
	} else {
		box(0, v, 5.2, 7.5, 5.9, 0.9, nickel);
		box(0, v, 6.1, 5.5, 4.7, 0.8, inset);
	}
	box(0, side * 21.95, 0, 7, 0.5, 2, state ? inset : steel);
}

export function couplingFrame(state, axisZ, front, reverse) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			latch(atAxis(m, axisZ), front ? 1 : -1, state);
			for (let i = start; i < scene.children.length; i++)
				scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
		},
		64,
		48,
		32,
		24,
		6,
	).data;
}
