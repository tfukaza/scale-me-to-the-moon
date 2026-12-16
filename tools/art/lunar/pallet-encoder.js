// A twin-reel film transport and a separate ejector for the last saved master.
// Coordinates are (x, z, elevation), in the foundation's orthographic frame.
import { releaseFrame } from './models.js';
import { bench, reel } from './storage.js';
import { dark, iron, nickel, pewter, panel, lamp, tau } from './mechanics.js';

const ink = 0x0f1b27,
	enamel = 0x325f54,
	edge = 0x6f9c82,
	oxide = 0x734638,
	steel = 0x455462,
	bone = 0xdfdfc9,
	blue = 0x365978;
const ready = lamp(0xb7ffe1),
	live = lamp(0xa5e7fe),
	alarm = lamp(0xff6b65);
const base = 22;
const port = [26, -19];
const stroke = [-24, -19, -13, -7, -3, 0, 0, 0, 4, 10, 16, 22];
const reach = [0, 0, 1, 3, 7, 11, 11, 8, 4, 1, 0, 0];

function chassis(m, projector, archive) {
	m.plate(89, 0, ink, 4);
	m.plate(88, 4, pewter, 2);
	m.plate(85, 6, iron, 11);
	m.plate(86, 17, projector ? enamel : blue, 3);
	m.plate(85, 20, nickel, 1);
	m.plate(83, 21, steel, 1);
	// The exposed end wall houses S3 or the encoder's local proof drawer.
	const [x, z] = port;
	m.block(x, z, base, 31, 37, 13, dark);
	for (const d of [-1, 1]) m.block(x, z + 16 * d, base + 0.2, 32, 3.3, 13.6, pewter);
	for (let i = 0; i < 2; i++) {
		m.block(x + 16, z, base + 0.8 + i * 6.2, 1.8, 28, 5.1, archive ? blue : enamel);
		m.block(x + 17, z, base + 2.4 + i * 6.2, 1.7, 13, 1.6, nickel);
	}
	m.block(x, z, 35.1, 31.8, 34, 1.6, nickel);
	m.block(x, z, 36.7, 30.2, 32.3, 1.5, ink);
	// The far side is part of the casting. Never draw it across the master.
	m.block(x - 13.7, z, 38.1, 2.1, 30, 6, steel);
	m.block(x - 13.7, z, 44.1, 2.3, 29.5, 1, nickel);
	// Slotted bed. The load and its travelling shoe are a single unit.
	m.block(0, 22, base, 79, 32, 1.5, dark);
	for (const z of [13, 31]) m.block(0, z, base + 1.5, 78, 2, 1.3, pewter);
	for (const x of [-35, 35]) {
		m.block(x, 22, base + 1.6, 4, 15, 0.5, iron);
		for (const z of [17, 22, 27]) m.block(x, z, base + 2.1, 3, 1.8, 0.55, nickel);
	}
	if (!projector) {
		// Removing FFmpeg exposes the cold store's air intake and two pull handles.
		m.block(-15, -17, base, 46, 39, 18, steel);
		m.block(-15, -17, 40, 47, 40, 2.3, nickel);
		m.block(-15, -17, 42.3, 44, 37, 3, blue);
		m.block(-15, -17, 45.3, 36, 29, 1.3, dark);
		for (let u = -29; u <= -1; u += 4) m.block(u, -17, 46.6, 2.5, 27, 1.2, pewter);
		for (const y of [23, 31]) {
			m.block(-15, 3, y, 42, 2.5, 7, iron);
			m.block(-15, 4.8, y + 2, 17, 1.6, 2.3, nickel);
		}
		// A storage-only machine has no film bed or slot lights.
		m.block(0, 22, 24.9, 74, 30, 12, blue);
		m.block(0, 22, 36.9, 75, 30.5, 2.2, nickel);
		for (const x of [-24, 0, 24]) {
			m.block(x, 22, 39.1, 22, 28, 2, steel);
			m.block(x, 24, 40.98, 14, 7, 1.42, ink);
			m.block(x, 24, 42.4, 11, 3.5, 2, pewter);
			m.block(x, 37.6, 29.5, 14, 2, 4.5, dark);
			m.block(x, 38.7, 30.2, 10, 1, 2, nickel);
		}
		return;
	}
	// Cast drive case and the guide for the moving optical head.
	m.block(-15, -17, base, 47, 39, 26.4, enamel);
	m.block(-15, -17, 48.4, 47.4, 39.5, 2.2, nickel);
	m.block(-15, -17, 50.6, 46, 38, 4.3, iron);
	for (const x of [-34, -30, -26, -22, -18]) m.block(x, 2.7, 29, 2, 0.95, 14, ink);
	m.block(-25, 3.2, 45, 19, 1.3, 1.3, edge);
	m.block(-1, 3, 26, 17, 7.2, 33, steel);
	m.block(-1, 7, 29, 12, 1.2, 24, ink);
	for (const x of [-5, 3]) m.post(x, 8, 30, 1.3, 25, nickel);
	const f = bench(m, Math.PI / 4);
	f.plate(panel(-7, 64, 49, 23, 4), 0, -29, 0, 8, enamel);
	for (const u of [-24, 10]) {
		f.box(u, -25, 48.6, 8, 10, 23, steel);
		f.axle(u, -21, 75, 4.5, 21, iron);
	}
	for (const i of [0, 1, 2]) f.box(-7, -19, 56 + 4 * i, 9, 1.5, 1.6, pewter);
}

function drums(m, frame) {
	const f = bench(m, Math.PI / 4);
	const turn = frame < 0 ? 0 : (frame * tau) / 12;
	for (const u of [-24, 10]) {
		reel(f, u, -11.5, 75, 16, 5, turn, edge, ink);
		const a = turn + 0.55;
		f.axle(u + Math.cos(a) * 12.8, -9.8, 75 + Math.sin(a) * 12.8, 1.7, 1.3, bone);
	}
	// The shutter is raised between passes, and lowers over the stock at mid stroke.
	const down = frame < 0 ? 0 : reach[frame];
	const y = 55 - down;
	m.block(-1, 13, y, 15, 13, 7, enamel);
	m.block(-1, 23, y + 1.5, 20, 14, 5.2, iron);
	m.block(-1, 23, y + 6.7, 18, 13, 1.4, nickel);
	m.block(-1, 23, y + 8.1, 16, 11, 1.7, enamel);
	m.block(-1, 23, y - 0.5, 17, 10, 2, dark);
	m.box(-1, 29.8, y + 2.5, 13, 1.2, 2.5, frame < 0 ? steel : ready);
}

// Lower face hides the moving shoe and just the foot of the load.
function apron(m) {
	m.block(0, 38.5, 22.1, 76, 4, 9, iron);
	m.block(0, 38.5, 31.1, 75, 3.5, 1.2, nickel);
	for (const u of [-33, 33]) {
		m.block(u, 39, 23.2, 8, 5, 10.2, enamel);
		m.shaft(u, 41.8, 27.5, 1.9, 1.4, nickel);
	}
	m.block(0, 42.6, 7, 73, 1.6, 9, dark);
}
function socket(m, n, busy) {
	const x = -31.5 + n * 9;
	m.block(x, 43.6, 8, 7.1, 1.1, 7, pewter);
	m.block(x, 44.3, 8.6, 6.2, 1.1, 5.6, ink);
	if (busy) m.box(x, 45.2, 9, 4.4, 1.2, 4.8, ready);
	else m.block(x, 44.95, 10.5, 4.4, 1.2, 1.6, nickel);
}

// The copier opens toward the public edge on reads. A master waiting for
// S3 sits in the lower drawer, separate from the last successful write.
function drawer(m, step) {
	const saving = step >= 4;
	const reach = [3, 7, 10, 13][step % 4];
	const x = 43 + reach,
		z = -19;
	m.block(43 + reach / 2, z, 21, reach + 0.5, 25, 2.2, dark);
	m.block(43 + reach / 2, z, 23.2, reach + 0.3, 23, 1.4, pewter);
	m.block(43 + reach / 2, z, 24.6, reach, 20, 5.2, saving ? 0xc59a73 : bone);
	if (saving)
		for (const d of [-1, 1]) m.block(43 + reach / 2, z + d * 5.7, 29.8, reach + 0.1, 2.5, 0.8, oxide);
	else m.block(43 + reach / 2, z, 29.8, reach, 5, 0.6, blue);
	m.block(x, z, 20.8, 1.4, 25, 6.6, steel);
	m.box(x + 1, z, 23, 1, 14, 2.4, saving ? lamp(0xffd0a8) : live);
}
function parcel(m, x, z, y, finished) {
	m.block(x, z, y, 19, 18, 1.4, ink);
	m.block(x, z, y + 1.4, 18.7, 17.7, 12.5, finished ? bone : 0xc59a73);
	m.block(x, z, y + 13.9, 19.2, 18.2, 2.1, finished ? bone : 0xe8cfac);
	for (const sign of [-1, 1]) {
		m.block(x + 5.5 * sign, z, y + 1.1, 2, 18.6, 15.4, finished ? enamel : oxide);
		m.block(x + 9.47 * sign, z, y + 5.4, 0.8, 8, 4, steel);
	}
	m.block(x, z + 9.1, y + 5, 5.6, 0.9, 5.6, finished ? blue : bone);
}
function carriage(m, i) {
	const x = stroke[i];
	m.block(x, 22, 24.8, 25, 23, 1.8, pewter);
	m.block(x, 22, 26.6, 23, 22, 0.9, dark);
	parcel(m, x, 22, 27.5, false);
}
function shelf(m, index) {
	const [x, z] = port;
	const h = 38.2 + index * 1.9;
	m.block(x, z, 38, 20, 21, h - 38 + 0.2, steel);
	m.block(x, z, h + 0.2, 25.5, 25.5, 1.4, pewter);
	m.block(x, z, h + 1.6, 23.6, 23.6, 0.5, dark);
	if (index > 0) parcel(m, x, z, h + 2.1, true);
}
function rim(m, pose) {
	const [x, z] = port;
	m.block(x + 13.7, z, 38.1, 2.1, 30, 6, steel);
	m.block(x + 13.7, z, 44.1, 2.3, 29.5, 1, nickel);
	m.block(x, z + 13.5, 38.4, 26, 2, 5.4, iron);
	m.block(x, z + 13.5, 43.8, 26, 2.1, 1, nickel);
	m.block(x + 14.8, z, 39, 1.6, 18, 4.2, ink);
	if (pose)
		m.box(x + 15.9, z, 40, 1, pose === 2 ? 15 : 9, 2.4, pose === 2 ? live : pose === 3 ? alarm : ready);
}

export function encodeFrame(id, pose, reverse) {
	return releaseFrame(
		(m, count, move, scene) => {
			const start = count();
			switch (id) {
				case 'body':
					chassis(m, pose > 0, pose !== 1);
					break;
				case 'transport':
					drums(m, pose - 1);
					break;
				case 'shoe':
					carriage(m, pose);
					break;
				case 'lip':
					apron(m);
					break;
				case 'out':
					shelf(m, pose);
					break;
				case 'cap':
					rim(m, pose);
					break;
				case 'drawer':
					drawer(m, pose);
					break;
				case 'ports':
					socket(m, pose % 8, pose >= 8);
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
