// A drawer on the right (+X) face of the foundation. One bay is half
// a floor tile along Z. Matching rails at either end make a continuous sill.
import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';
import { finish } from './clockwork.js';

const pitch = 12 * Math.SQRT2;
const voidSteel = 0x0e161f,
	iron = 0x30383f,
	oxide = 0x463537,
	steel = 0x777d83,
	nickel = 0xd7dfdf;
const paint = [0x697680, 0x4988b0, 0x4b9076, 0x98474f, 0x508c9e, 0x816d8c];

function bay(m, style, pose) {
	const enamel = paint[style];
	const lift = [0, 0.28, 0.84, 1, 0.8, 0.29][pose];
	const block = m.block;
	// The steel foot wraps the rim. A dark rear plate, cheek plates and
	// overhanging cap frame a real open well, shadowed by the top rail.
	block(-4, 0, 16, 11, pitch, 3, voidSteel);
	block(-4, 0, 18, 12, pitch, 1.4, steel);
	block(-7, 0, 19, 4, pitch, 11, oxide);
	block(-4.8, 0, 19, 1.2, pitch - 1, 11, voidSteel);
	for (const side of [-1, 1]) {
		const z = side * (pitch / 2 - 0.87);
		block(-1.9, z, 19, 7.9, 1.74, 11, iron);
		block(2.1, z, 19, 0.75, 1.7, 11, steel);
		m.shaft(2.7, z, 20.3, 0.72, 0.7, nickel, true);
	}
	block(-3.5, 0, 29.6, 10.8, pitch, 1.5, iron);
	block(1.9, 0, 30.1, 1.4, pitch, 0.9, nickel);
	// A keyed enamel tab along the back of the guide and a clamping screw.
	block(-4.4, 0, 31.1, 4, pitch - 3, 0.9, enamel);
	m.post(-4.4, 5.1, 32, 0.88, 0.55, nickel);
	const contact = pose === 2 || pose === 3 || pose === 4;
	m.box(2.1, 0, 18.15, 1.3, 5, 1.3, contact ? lamp(0x91d9d8) : finish(enamel));

	// Guided ram, travelling shoe, quarter-turn valve, paired tappets,
	// coupled jaws, and a rising pawl. Motion stays inside the cheek plates.
	if (style === 0) {
		const y = 20 + lift * 6;
		for (const z of [-3.4, 3.4]) m.post(-1.7, z, 19, 1, 10.8, steel);
		block(-0.2, 0, y - 0.8, 4, 10, 3, iron);
		block(1.8, 0, y, 1.9, 9.8, 2.8, nickel);
	} else if (style === 1) {
		const z = 4.3 - 8.6 * lift;
		for (const y of [21.5, 27.5]) m.shaft(-2, 0, y, 0.75, 14, steel);
		block(-0.7, z, 20.4, 4, 4.6, 8.4, enamel);
		block(1.4, z, 21, 2.1, 3.4, 7, nickel);
	} else if (style === 2) {
		m.shaft(-1, 0, 24.5, 5.2, 3, enamel, true);
		m.shaft(0.6, 0, 24.5, 4, 1.3, iron, true);
		block(1.7, 0, 23.3, 2, 10.7, 2.4, nickel).rotation.x = (pose * Math.PI) / 6;
		m.shaft(2.9, 0, 24.5, 1.3, 1.1, oxide, true);
	} else if (style === 3) {
		for (const sign of [-1, 1]) {
			const z = sign * 3.3,
				y = 20.5 + 5 * (sign === 1 ? lift : 1 - lift);
			m.post(-1, z, 19, 1.5, 10.8, steel);
			block(-0.5, z, y - 0.6, 4.6, 4.9, 3.7, enamel);
			block(1.8, z, y, 1.8, 4.9, 2.9, nickel);
		}
	} else if (style === 4) {
		m.shaft(-1.8, 0, 24.5, 1.6, 13, steel);
		for (const side of [-1, 1]) {
			const z = side * (5.2 - 3.4 * lift);
			block(-0.5, z, 20.7, 4.6, 2.5, 7.5, nickel);
			block(1.8, z, 23.1, 1, 2.7, 3.1, enamel);
		}
	} else {
		m.shaft(-2, 0, 24.5, 3.2, 4, enamel, true);
		block(0.9, 0, 23, 2.7, 11, 3, nickel).rotation.x = 0.76 - 1.52 * lift;
		m.shaft(2.4, 0, 24.5, 1.4, 1.3, oxide, true);
	}
}

export function bankFrame(style, pose) {
	return releaseFrame((m) => bay(m, style, pose), 160, 176, 80, 122, 6).data;
}
