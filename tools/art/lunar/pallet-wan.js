// Two opposed duplex transceivers on the workshop's 3×3 telecom plinth.
// Only the fixed light guides and mechanical contacts live in this bake.
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { projectPoint } from './infrastructure.js';

const enamel = 0x31556e, blue = 0x507d91, black = 0x101a24;
const rail = 44;
const tracks = [-16, 16];
export const isolationSteps = 6;
export const guideSamples = tracks.map(z => Array.from({ length: 33 }, (_, i) =>
	projectPoint(z < 0 ? i - 16 : 16 - i, z, rail + 2.4)));
export const barPixels = [-1, 1].map(side => Array.from({ length: 5 }, (_, i) =>
	projectPoint(side * 36, side * 16 + (i - 2) * 4, 60.6)));

function base(m) {
	const width = 72 * Math.SQRT2;
	m.block(0, 0, 0, width, width, 2, black);
	for (const [w, h, height, color] of [
		[101, 2, 2, pewter], [99, 4, 9, iron],
		[100, 13, 2, nickel], [98, 15, 1.5, dark], [94, 16.5, 2, enamel],
	]) m.plate(w, h, finish(color), height);
	for (let j = -6; j <= 6; j++) {
		m.block(j * 6, 49.5, 5, 3, 1, 6, black);
		m.block(49.5, j * 6, 5, 1, 3, 6, black);
	}
	m.block(0, 0, 18.5, 51, 82, 1.5, black);
	for (let j = -4; j <= 4; j++)
		m.block(j * 5, 0, 20, 2.4, 80, 1.2, pewter);
	for (const s of [-1, 1]) {
		m.block(0, s * 39, 20, 77, 5, 5, dark);
		m.block(0, s * 39, 25, 74, 4, 1.3, nickel);
		m.block(0, s * 36, 20, 58, 2, 3, iron);
	}
}
function terminal(m, sign, mode) {
	const x = sign * 36;
	m.block(x, 0, 18.5, 19, 73, 36, enamel);
	m.block(x, 0, 54.5, 20, 74, 2, nickel);
	m.block(x, 0, 56.5, 18, 72, 2, iron);
	for (const z of tracks) {
		const band = z < 0 ? 0x378571 : 0x496ba2;
		m.block(x, z, 58.5, 16, 24, 1.3, band);
		for (let j = -2; j <= 2; j++) m.block(x, z + j * 4, 59.8, 10, 2, 0.8, dark);
		m.shaft(sign * 45.5, z, 39, 11, 2.6, iron, true);
		m.shaft(sign * 47.7, z, 39, 9, 1.8, pewter, true);
		m.shaft(sign * 49.1, z, 39, 6.5, 1, dark, true);
		m.ring(sign * 49.6, z, 39, 6, 0.8, blue, 'x');
		m.shaft(sign * 50, z, 39, 3.1, 1, mode === 'fault' ? 0xc54935 : band, true);
		// Broad flanged jack and sprung ceramic insulators.
		m.shaft(sign * 25, z, rail, 9.3, 5.2, dark, true);
		m.shaft(sign * 22, z, rail, 9.7, 2, nickel, true);
		m.shaft(sign * 19, z, rail, 8, 4, band, true);
		m.ring(sign * 17, z, rail, 7.3, 1.1, dark, 'x');
		m.shaft(sign * 17, z, rail, 5.9, 1.9, pewter, true);
	}
	// Overload cut-out beacon and contactor on the outer cheek.
	m.post(x, -30, 58.5, 4.1, 13, iron);
	for (let i = 0; i < 3; i++) m.post(x, -30, 61 + 4 * i, 6, 1.7, nickel);
	const lens = mode === 'fault' ? lamp(0xff624d) : mode === 'ready' ? 0x52796f : 0x364452;
	m.drum(x, -30, 71.5, 3.8, 5, lens);
	m.post(x, -30, 76.5, 4.3, 1.4, dark);
	m.block(x, 37.5, 24, 12, 2, 26, dark);
	for (let j = 0; j < 3; j++)
		m.box(x, 39, 27 + 7 * j, 9, 1.3, 3, lens);
}

function guides(m, gap) {
	const tip = gap * 9;
	for (const z of tracks) {
		for (const sign of [-1, 1]) {
			const x = sign * (16.4 + tip) / 2;
			m.shaft(x, z, rail, 5, 16.4 - tip, z < 0 ? 0x255447 : 0x304166, true);
			// The ceramic nose slides with the sleeve. The exposed copper
			// end reads as a disconnected contact even when the lamp is dark.
			m.ring(sign * (tip + 2.1), z, rail, 5.6, 1.05, 0xc6c9b4, 'x');
			if (tip > 0) {
				m.shaft(sign * (tip + 0.45), z, rail, 3.5, 0.92, 0xba8b68, true);
			}
		}
	}
}

export function wanFrame(layer, state, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const first = count();
		if (layer === 'case') {
			base(m);
			terminal(m, -1, state);
		} else if (layer === 'guide') guides(m, state / isolationSteps);
		else terminal(m, 1, state);
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
