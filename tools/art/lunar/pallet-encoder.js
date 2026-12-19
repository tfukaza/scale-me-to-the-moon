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
const sill = 51;
const stroke = [-24, -19, -13, -7, -3, 0, 0, 0, 4, 10, 16, 22];
const reach = [0, 0, 1, 3, 7, 11, 11, 8, 4, 1, 0, 0];
// At the last platen stop the shoe turns the corner. Its top and
// orientation are unchanged while it rolls into the filing cabinet.
const feed = [22, 21, 19, 16, 12, 8, 4, 0, -4, -8, -12, -15, -17];
const stop = stroke.at(-1);
const amber = lamp(0xffbf48);

function chassis(m, projector, archive) {
	m.plate(89, 0, ink, 4);
	m.plate(88, 4, pewter, 2);
	m.plate(85, 6, iron, 11);
	m.plate(86, 17, projector ? enamel : blue, 3);
	m.plate(85, 20, nickel, 1);
	m.plate(83, 21, steel, 1);
	// The upper deck and the near side of the locker are a separate
	// casting. Leave a clear path from the press to its lower mouth.
	const [x, z] = port;
	m.block(x, z, base, 32, 36, 0.5, steel);
	m.block(x, z - 15, base + 0.5, 32, 5, 24.5, dark);
	m.block(x - 15.5, z, base + 0.5, 2.5, 34, 24.5, archive ? blue : enamel);
	if (projector) {
		m.block(stop, -5, 22.5, 24, 34, 0.35, dark);
		for (let i = -23; i <= 9; i += 4)
			m.shaft(stop, i, 23.6, 1.2, 21, i % 8 === 1 ? nickel : pewter, true);
	}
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
		reel(f, u, -11.5, 75, 16, 5, turn, frame < 0 ? edge : 0x8bcf95, ink);
		const a = turn + 0.55;
		f.axle(u + Math.cos(a) * 12.6, -9.8, 75 + Math.sin(a) * 12.6, 2, 1.4, bone);
		f.box(u + Math.cos(a) * 12.6, -8.2, 75 + Math.sin(a) * 12.6, 3, 1, 2.8, frame < 0 ? steel : ready);
	}
	// The shutter is raised between passes, and lowers over the stock at mid stroke.
	const down = frame < 0 ? 0 : reach[frame] * 1.24;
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
	if (busy === 2) {
		m.block(x, 46, 8, 5.8, 3.4, 9.2, oxide);
		m.box(x, 46.9, 10, 5.5, 2.3, 7, amber);
		m.box(x, 47.3, 14.8, 5.3, 2.5, 2.3, lamp(0xffefb4));
	} else if (busy) m.box(x, 45.2, 9, 4.4, 1.2, 4.8, ready);
	else m.block(x, 44.95, 10.5, 4.4, 1.2, 1.6, nickel);
}

// A steel shutter closes behind the incoming carton. The model above
// represents the most recent successful write, even during a new one.
function locker(m, step) {
	const [x, z] = port;
	const opening = step * 4;
	m.block(x + 11.5, z, 22.4, 10, 35.6, 24.8, steel);
	m.block(x + 16.7, z, 23.2, 1.8, 32.2, 22.9, 0x3977a2);
	for (const h of [24.4, 33.6, 39.8]) {
		m.block(x + 17.5, z, h, 1.8, 25, 5.2, ink);
		m.block(x + 18.1, z, h + 0.6, 1.55, 23, 4.2, blue);
		m.block(x + 19, z, h + 2, 1.2, 11, 1.25, nickel);
	}
	m.block(x + 11, -1.1, 24.3, 6.5, 4, 22.5, nickel);
	m.block(x + 11, 1.1, 25.3, 4.8, 2, 20, iron);
	m.box(x + 11, 2.2, 36.3, 2.8, 1.2, 7, step ? amber : pewter);
	// The curtain rides in the same slots as its nickel counterweight.
	const edge = 24.2 + opening;
	m.block(stop, -1.4, edge, 23, 2.8, 47.6 - edge, blue);
	for (let y = edge + 5; y < 46; y += 5) m.block(stop, 0.2, y, 22, 1.2, 1.2, iron);
	m.block(stop, 0.3, edge, 23, 2.5, 3.1, nickel);
	m.block(stop, 1.6, edge, 12, 1.3, 1.8, oxide);
	m.block(x, z, sill - 4.2, 34.4, 36.2, 2.6, nickel);
	m.block(x, z, sill - 1.6, 32.8, 34, 1.65, ink);
	for (const z0 of [-31, -7]) {
		m.post(x - 13.6, z0, sill, 2.3, 11.2, steel);
		m.post(x - 13.6, z0, sill + 11.2, 2.4, 1.7, bone);
	}
	m.block(x - 13.6, z, sill, 2.6, 26, 7, blue);
	m.block(x - 13.6, z, sill + 7, 2.8, 27, 1.2, nickel);
}

// The side drawer accepts a direct upload or ejects a copy. A local
// encoder hands its load in through the roller gate instead.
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
// Register the shared cargo at the actual height of the shoe and output
// plate. The two projections use the same 24:14 camera as releaseFrame.
export function encoderMounts() {
	const sin = 14 / 24, cos = Math.sqrt(1 - sin * sin);
	const anchor = (x, z, y) => [Math.round((x - z) / Math.SQRT2), Math.round((x + z) * sin / Math.SQRT2 - y * cos)];
	return {
		input: stroke.map((x) => anchor(x, 22, 27.5)),
		feed: feed.map((z) => anchor(stop, z, 27.5)),
		output: Array.from({ length: 6 }, (_, i) => anchor(...port, sill + i * 1.9 + 2.1)),
	};
}
function carriage(m, x, z) {
	m.block(x, z, 24.8, 22, 22, 1.8, pewter);
	m.block(x, z, 26.6, 21, 21, 0.9, dark);
}
function shelf(m, index) {
	const [x, z] = port;
	const h = sill + index * 1.9;
	m.block(x, z, sill - 0.2, 20, 21, h - sill + 0.4, steel);
	m.block(x, z, h + 0.2, 25.5, 25.5, 1.4, pewter);
	m.block(x, z, h + 1.6, 23.6, 23.6, 0.5, dark);
}
function rim(m, pose) {
	const [x, z] = port;
	m.block(x + 13.7, z, sill, 2.1, 30, 6, steel);
	m.block(x + 13.7, z, sill + 6, 2.3, 29.5, 1, nickel);
	m.block(x, z + 13.5, sill, 26, 2, 5.4, blue);
	m.block(x, z + 13.5, sill + 5.4, 26, 2.1, 1, nickel);
	m.block(x + 14.8, z, sill + 1, 1.6, 18, 4.2, ink);
	for (const sign of [-1, 1]) {
		m.block(x + 14, z + sign * 11, sill + 0.2, 3.6, 4.2, 8, pewter);
		m.block(x + 14, z + sign * 11, sill + 8.2, 3.7, 4.2, 1.4, bone);
	}
	if (pose)
		m.box(x + 15.9, z, sill + 1.8, 1, pose === 2 ? 15 : 9, 3, pose === 2 ? live : pose === 3 ? alarm : ready);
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
					carriage(m, stroke[pose], 22);
					break;
				case 'transfer':
					carriage(m, stop, feed[pose]);
					break;
				case 'locker':
					locker(m, pose);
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
					socket(m, pose % 8, Math.floor(pose / 8));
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
