// Kafka's front index file, keyed to the azimuth and rollers of the
// release reel in storage.js. It sits below the paper feed on its skid.
import { bench } from './storage.js';
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, mint, lamp } from './mechanics.js';

const navy = 0x28506a;
const red = 0xee6a5a;
const tab = [0x39819d, 0x64905d];
const seats = [-13, 8];
// The off-white punched tape reflects the light from the reader slit.
const paper = finish(0xfffae9).clone();
paper.metalness = 0;
paper.emissive.setHex(0x817b68);

function rack(f) {
	// Two folded brackets extend the skid. Neither obstructs the reel.
	for (const x of [-18, 13]) {
		f.box(x, 29, 11.2, 5, 16, 2.8, pewter);
		f.rod([x, 21, 21], [x, 33, 14], 1.9, iron);
	}
	f.box(-2.5, 34, 10, 46, 10, 3, iron);
	f.box(-2.5, 34, 13, 45, 9, 3, nickel);
	f.box(-2.5, 34, 16, 43, 8, 1, dark);
	for (const x of seats) {
		f.box(x, 31.5, 17, 19.5, 2, 4, pewter);
		f.rod([x - 9, 33.1, 19.5], [x + 9, 33.1, 19.5], 1.1, nickel);
	}
}

function lip(f) {
	f.box(-2.5, 38, 12, 46, 2.2, 6, navy);
	for (const x of seats) {
		f.box(x, 39.2, 13, 16, 0.6, 3.6, dark);
		f.rod([x - 9, 36.8, 18], [x + 9, 36.8, 18], 1.3, pewter);
	}
	for (const x of [-23.5, -2.5, 18.5]) {
		f.box(x, 37, 15, 2.8, 5, 5, iron);
		f.axle(x, 39.5, 17.5, 0.95, 1.1, nickel);
	}
}

function receipt(f, slot, phase) {
	const x = seats[slot];
	// Only the portion above the slit is exposed. Scroll the ink with
	// the paper, including the two perforated edges of the tape.
	const top = 17 + [4, 9, 13, 17, 21, 24, 27, 30][phase];
	f.box(x, 35, 17, 16, 1.6, top - 17, paper);
	f.box(x, 35.9, top - 3.5, 16, 0.5, 3.5, tab[slot]);
	for (let i = 0; i < 5; i++) {
		const y = top - 7.2 - 3.9 * i;
		if (y < 17) break;
		const length = (i + slot) % 2 ? 6 : 9;
		f.box(x + (length - 9) / 2, 35.9, y, length, 0.5, 1.5, iron);
		for (const side of [-1, 1]) f.box(x + side * 6.7, 35.9, y, 1.2, 0.5, 1.4, pewter);
	}
}

export function logFrame(index, reverse) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			const f = bench(m);
			if (index === 0) rack(f);
			else if (index === 1) lip(f);
			else if (index < 18) receipt(f, Math.floor((index - 2) / 8), (index - 2) % 8);
			else f.box(seats[index % 2], 39.8, 13.3, 12, 1, 2.8, lamp(index < 20 ? mint : red));
			for (let i = start; i < scene.children.length; i++)
				scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
		},
		96,
		64,
		48,
		32,
		6,
	).data;
}
