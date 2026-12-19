// An open steel frame keyed to the two side rails of the existing deck.
// The rear stays clear of the power hub and the front is cantilevered to
// leave the printer, coupling and all three tool mounts accessible.
import { releaseFrame } from './models.js';
import { atAxis } from './pallet-cutaway.js';

const ink = 0x17232b,
	iron = 0x323d42,
	steel = 0x718083,
	nickel = 0xb6c6bf,
	pine = 0x254e42,
	sage = 0x537b64;

// 88 projected pixels from deck to deck, with the upper sill extending
// 13 model units beneath the upper mounting plane.
const ceiling = 88 / Math.sqrt(1 - (7 / 12) ** 2) - 13;
const rail = 63;

function column({ box, shaft }, u, v, finish) {
	box(u, v, 1.9, 13, 13, 2.5, ink);
	box(u, v, 4.4, 12, 12, 2, steel);
	box(u, v, 6.4, 10, 10, 5.6, finish);
	box(u, v, 12, 10.5, 10.5, 1.4, nickel);
	// Opposed flanges, inset web and an open channel on each side.
	for (const s of [-1, 1]) {
		box(u, v + 3.6 * s, 13.4, 8, 1.8, ceiling - 22.4, finish);
		shaft(u + 3.5, v + s * 3, 8.8, 1.2, 4, nickel, true);
	}
	box(u, v, 13.4, 2.5, 5.4, ceiling - 22.4, steel);
	box(u, v, ceiling - 9, 10, 10, 5, iron);
	box(u, v, ceiling - 4, 11, 11, 1.8, steel);
	box(u, v, ceiling - 2.2, 13, 13, 2.2, pine);
}

function rear(tool) {
	const { bar, box } = tool;
	column(tool, rail, -rail, pine);
	bar([rail, -rail, 12], [29, -rail, ceiling - 4], 2.6, steel);
	bar([rail, -rail + 4, ceiling - 7], [32, -rail + 4, 6], 2.3, sage);
	box(30, -rail, 2.3, 13, 8, 5, iron);
	box(30, -rail, 7.3, 11, 7, 1.5, steel);
	box(46, -rail, ceiling - 4, 34, 9, 4, iron);
}

function front(tool) {
	const { bar, box, shaft } = tool;
	// Keep the near post outboard of a full 24-pixel carton on the
	// lower inlet. Its foot shares the corner shoe of the four-tile sill.
	const v = -50;
	const middle = ceiling * 0.5;
	column(tool, rail, v, sage);
	// Two short braces share a gusset in the middle of the end frame.
	bar([rail, -rail, 11], [rail, v, middle], 2.1, nickel);
	bar([rail, v, middle], [rail, -rail, ceiling - 5], 2.1, steel);
	box(rail, v, middle - 4, 10, 10, 7, pine);
	shaft(rail + 5, v, middle - 0.5, 1.75, 1.2, nickel, true);
	box(rail, -56.5, middle - 9, 7, 10, 3, iron);
	// The angled knee carries an upper stringer, keeping the side of the
	// lower tools in view even when their press heads are raised.
	bar([rail, v, ceiling - 27], [rail, -39, ceiling - 4], 2.8, pine);
	box(rail, -42, ceiling - 5, 9, 6.5, 5, steel);
}

function compactFrame(tool, near) {
	const { bar, box, shaft } = tool;
	const v = near ? -50 : -rail;
	box(rail, v, 2, 13, 13, 3, ink);
	box(rail, v, 4.5, 12, 12, 2, steel);
	box(rail, v, 13, 9, 9, 16, near ? sage : pine);
	box(rail, v, 13.5, 2.5, 5.5, 12, steel);
	box(rail, v, 21.5, 13, 13, 3, iron);
	box(rail, v, 23.5, 11, 11, 1.5, nickel);
	shaft(rail + 2.8, v + 2.8, 5, 1.1, 1.2, nickel, true);
	if (near) bar([rail, v + 12, 6], [rail, v, 21], 3.2, pine);
	else {
		bar([rail - 19, v, 5], [rail, v, 21], 3.2, sage);
		box(rail - 20, v, 2.5, 7, 8, 3, steel);
	}
}

export function supportFrame(near, compact, reverse) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			for (const axisZ of [false, true]) {
				const tools = atAxis(m, axisZ);
				if (compact) compactFrame(tools, near);
				else (near ? front : rear)(tools);
			}
			for (let i = start; i < scene.children.length; i++)
				scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
		},
		256,
		256,
		128,
		172, // lower mount anchor 197, deck plane 25 pixels above it
		6,
	).data;
}
