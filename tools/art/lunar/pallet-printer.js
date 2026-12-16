// Optical printer on the same mount as the film archive. Face the exposure
// table diagonally so its four cassettes project to a single row of sockets.
import { releaseFrame } from './models.js';
import { bench, blenderHood } from './storage.js';
import { dark, iron, nickel, pewter, panel, lamp } from './mechanics.js';

const ink = 0x101b24,
	steel = 0x465461,
	oxide = 0xb76142,
	copper = 0xb56843,
	blue = 0x315f7e,
	bone = 0xe1dfcd;
const glass = lamp(0x86dcff),
	ready = lamp(0xb3eadb);

function body(m, f) {
	// Sealed vacuum cabinet, upper turret and two shock mounts.
	m.plate(88, 0, dark, 4);
	m.plate(87, 4, pewter, 1.5);
	m.plate(85, 5.5, steel, 10);
	m.plate(86, 15.5, nickel, 1.7);
	m.plate(83, 17.2, iron, 1);
	for (const side of [-1, 1]) {
		m.block(0, side * 42.65, 7, 67, 1, 7, iron);
		for (let i = -27; i <= 29; i += 7) m.block(i, side * 43.25, 8, 3, 0.5, 5, steel);
		m.block(side * 42.65, 0, 7, 1, 66, 7, iron);
		f.box(side * 27, -5, 18.2, 10, 18, 23, steel);
		f.box(side * 27, -5, 41.2, 11, 18, 2, pewter);
		f.box(side * 27, -5, 43.2, 10, 17, 3.2, oxide);
		f.box(side * 27, 4.1, 21, 7, 0.7, 17, ink);
		for (let i = 23; i < 38; i += 4) f.box(side * 27, 4.6, i, 6, 0.85, 1.3, pewter);
		f.post(side * 27, -4, 46.4, 3, 2, nickel);
	}
	f.plate(panel(0, 39, 49, 42, 5), 0, -27, 0, 20, steel);
	f.plate(panel(0, 41, 43, 35, 4), 0, -6.6, 0, 1.6, iron);
	f.box(0, -0.8, 20, 44, 8, 12, ink);
	f.box(0, 3.3, 30, 45, 1, 1.3, pewter);
	for (const x of [-17, 17]) {
		f.box(x, -3, 28, 6, 8, 23, steel);
		f.post(x, 1.6, 30, 1.65, 18, nickel);
		f.axle(x, 1, 49, 4.7, 7, iron);
		f.axle(x, 4.8, 49, 3.2, 1.2, copper);
	}
	f.axle(0, -3.2, 60, 15, 10, dark);
	// The receiving bench sits below the lens. The drawer backs
	// disappear underneath the shutter instead of extending off the deck.
	f.box(0, 18, 14, 74, 31, 4.6, steel);
	f.box(0, 18, 18.6, 73, 30, 1.1, ink);
	for (const x of [-36, 36]) {
		f.box(x, 19, 18.5, 2.2, 30, 7.6, pewter);
		f.box(x, 19, 26.1, 2.4, 30, 0.8, steel);
	}
}
function lens(f, pose) {
	const sweep = pose ? Math.sin((2 * Math.PI * (pose - 1)) / 12) : 0;
	f.plate(blenderHood(), 0, 1, 60, 8.5, oxide, -0.13 + sweep * 0.36);
	f.axle(0, 5, 60, 11.25, 10.2, iron);
	f.axle(0, 10.6, 60, 10.6, 1.8, pewter);
	f.axle(0, 12, 60, 9.1, 1.4, bone);
	f.ball(0, 13, 60, 8.5, 5.3, blue);
	f.ball(-2 + sweep * 2, 17.8, 62, 1.65, 0.95, pose ? 0xe4fbff : 0x748ca4);
	if (pose) f.box(sweep * 5, 18.6, 58, 3.6, 0.7, 1.8, glass);
}
// Fit a pair of guides and a deep well only on a purchased slot.
function well(f, installed) {
	if (!installed) {
		f.box(0, 18, 19.7, 16.8, 29, 2, steel);
		for (const z of [14, 18, 22]) f.box(0, z, 21.7, 10, 1.5, 0.4, iron);
		return;
	}
	f.box(0, 18, 19.7, 17.1, 29, 1, ink);
	for (const x of [-7.6, 7.6]) {
		f.box(x, 18, 20.7, 1.6, 29, 2.9, steel);
		f.box(x, 18, 23.6, 1.7, 29, 0.75, nickel);
	}
	f.box(0, 10, 20.7, 12.5, 8, 1.6, iron);
	f.box(0, 10, 22.3, 11, 3.2, 0.7, blue);
}
// A preview gets one red-banded plate. A full-size job carries a
// thicker pack of negatives. The finished exposure leaves in blue.
function plate(f, i, preview) {
	const z = [8, 9, 10, 12, 14, 17, 19, 21, 23, 24, 25, 26][i];
	const lift = [16, 19, 22, 23, 23, 23, 23, 23, 23, 23, 22, 20][i];
	const depth = preview ? 4 : 7;
	const top = lift + depth;
	// A dark lift rides under the pack. The pair of scan guides
	// behind it remain visible while work occupies the well.
	for (const side of [-1, 1]) f.box(side * 5.5, 6.3, 24, 1.5, 3, 4, blue);
	f.box(0, 6.3, 27.7, 12, 3.3, 1.7, pewter);
	f.box(0, 8.1, 27.8, 9, 0.8, 1.3, glass);
	f.box(0, z, lift, 12, 11, depth, preview ? 0xbec9cb : 0xc49774);
	f.box(0, z, top, 12.5, 11.5, 1.6, bone);
	if (!preview) f.box(0, z + 5.55, lift + 3, 11.4, 0.5, 1, steel);
	const tape = i >= 9 ? blue : preview ? 0xb02b3e : 0x196f67;
	f.box(0, z + 5.9, lift + 0.2, 4, 0.7, depth + 1.5, tape);
	if (preview && i < 9) {
		for (const side of [-1, 1]) f.box(0, z + side * 3.5, top + 1.6, 4, 4.4, 0.6, tape);
	} else f.box(0, z, top + 1.6, 4, 11.4, 0.6, tape);
	if (i >= 3 && i <= 8) f.box(0, z + i * 1.6 - 9, top + 2.25, 12.5, 1.8, 0.6, glass);
}
function lip(f, occupied) {
	f.box(0, 33, 14.4, 17.7, 3.5, 12, steel);
	f.box(0, 33, 26.4, 17.8, 3.8, 1.3, pewter);
	f.box(0, 34.9, 20.1, 12, 1.2, 4.8, ink);
	f.box(0, 35.6, 21.3, 8, 0.8, 2, occupied ? ready : iron);
}
export function printerFrame(id, pose, reverse) {
	return releaseFrame(
		(m, count, move, scene) => {
			const start = count();
			const f = bench(m, Math.PI / 4);
			switch (id) {
				case 'body':
					body(m, f);
					break;
				case 'lens':
					lens(f, pose);
					break;
				case 'well':
					well(f, pose === 1);
					break;
				case 'preview':
				case 'final':
					plate(f, pose, id === 'preview');
					break;
				case 'lip':
					lip(f, pose === 1);
					break;
				default:
					throw Error(id);
			}
			for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
