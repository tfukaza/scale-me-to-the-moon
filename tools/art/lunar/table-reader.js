// The same reader can check a row on the drum while a previous page
// is still feeding the cable. Its two drives have no common clock.
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { tableHousing } from './pallet-vault.js';
import { dark, ivory, iron, lamp, nickel, pewter, tau } from './mechanics.js';

const navy = 0x254262, blue = 0x396489, brass = 0xd99544, enamel = 0x429b93;
const offset = -18, low = 11, start = 48, end = 80;
const intake = [-56, 28, 24];
const chase = [54, 9, 70];
export const register = {
	inlet: projectPoint(...intake),
	seat: projectPoint(offset, start, low),
	mouth: projectPoint(offset, end, low),
	chase: projectPoint(...chase),
};

// A 1950s punched-card collator on the side of the drum. Each complete
// stroke advances one of the windows. Amber signifies a rewrite, green
// a read. All the drawers share the casting and the turnaround bed.
const columns = 3, rows = 5;
export const windows = columns * rows;
function registerBank({ block, box, post, shaft, strut }, lit, writing) {
	const [x, z, h] = chase;
	block(x, 1, 0, 29, 65, 6, iron);
	block(x - 1, 1, 6, 26, 61, h - 9, navy);
	block(x + 12.5, 1, 8, 3, 56, h - 14, dark);
	for (const side of [-1, 1]) {
		block(x + 10, 1 + side * 29, 6, 11, 4, h - 8, blue);
		post(x + 15.6, 1 + side * 29, 11, 1.1, h - 17, nickel);
		for (const y of [8, h - 7]) shaft(x + 15.5, 1 + side * 29, y, 1.6, 3, brass, true);
	}
	for (let i = 0; i < windows; i++) {
		const v = 1 + 18 * (1 - i % columns), y = h - 15 - 10.8 * Math.floor(i / columns);
		block(x + 14, v, y, 3, 16.5, 9, pewter);
		block(x + 15.6, v, y + 0.9, 1.2, 15.5, 7.3, iron);
		const on = lit === i || lit === windows;
		box(x + 16.25, v, y + 2, 0.6, 13.8, 5, on ? lamp(writing ? 0xffab4c : 0x58eacb) : 0x24303c);
		box(x + 16.6, v, y + 1, 0.6, on ? 13.8 : 7, 1.6, on ? lamp(ivory) : nickel);
	}
	// A fluted motor turns the print bed. A single raised plate shows
	// the current row even if its outgoing cable is still occupied.
	block(x, 0, h - 4, 31, 65, 3, blue);
	block(x, z, h - 1, 28, 28, 1.1, dark);
	for (let i = -2; i <= 2; i++) shaft(x, z + i * 4.2, h - 2, 2, 23, i % 2 ? iron : pewter, true);
	for (const side of [-1, 1]) {
		block(x + side * 13, z, h - 1, 2.5, 28, 2, nickel);
		block(x, z + side * 13, h - 1, 28, 3, 1.5, ivory);
	}
	for (const side of [-1, 1]) {
		const u = x + side * 8;
		block(u, -19, h - 1, 5, 13, 8, iron);
		strut([u, -22, h + 6], [u, -11, h + 11], 2.3, nickel);
	}
	shaft(x, -11, h + 11, 4.4, 21, enamel, true);
	shaft(x, -11, h + 11, 2.8, 24, brass, true);
}

function reader({ block, post, shaft, box, ring }, pose, indexed) {
	// Cream rim, alternating spokes and an eccentric pin on the reading
	// wheel. An index engages a separate turquoise comb beside the disk.
	const x = 16, z = 44, h = 52;
	block(x, z - 6, h - 22, 36, 13, 44, navy);
	block(x, z, h - 21, 34, 7, 42, iron);
	shaft(x, z + 4, h, 17.7, 4.2, nickel);
	shaft(x, z + 7, h, 15.8, 3, dark);
	ring(x, z + 9, h, 16.7, 1.25, ivory, 'z');
	const phase = pose > 0 ? (pose - 1) / 16 : 0;
	for (let i = 0; i < 8; i++) {
		const a = (phase + i / 8) * tau;
		const u = Math.cos(a), v = Math.sin(a);
		const color = i === 0 ? brass : i % 2 ? pewter : enamel;
		const spoke = block(x + 9 * u, z + 9, h + 9 * v - 1.5, 10.7, 2, 3, color);
		spoke.rotation.z = a;
		if (!(i % 2)) shaft(x + 12 * u, z + 10.6, h + 12 * v, 1.7, 1.8, i ? nickel : lamp(0xffd37b));
	}
	shaft(x, z + 11, h, 5.2, 3, brass);
	shaft(x, z + 13, h, 3.1, 1.6, dark);
	shaft(x, z + 14, h, 1.6, 1.2, ivory);
	for (const side of [-1, 1]) {
		block(x + 16 * side, z + 4, 23, 3, 6, 15, blue);
		post(x + 16 * side, z + 4, 38, 1.5, 2, nickel);
	}
	block(x, z + 3, 22, 32, 9, 10, dark);
	for (let i = 0; i < 6; i++) {
		const u = x + (i - 2.5) * 4.9;
		block(u, z + 8, 23, 4, 2, 7, indexed ? enamel : pewter);
		box(u, z + 9.4, 24, 3, 0.85, 5, lamp(indexed ? 0x70f6ce : 0xdcb475));
	}
	// The reading bar follows the carriage rails on the left. It rests
	// at the sill between calls. The emitter and head share one pose.
	const head = pose === 0 ? 29 : 50 - 19 * Math.cos(tau * phase);
	for (const side of [-1, 1]) post(-18 + side * 12, 36, 23, 1.7, 53, nickel);
	for (let i = 0; i < 8; i++) {
		const elevation = 27 + i * 6;
		block(-18, 30, elevation, 19, 7, 4.5, i % 2 ? blue : cobalt);
		block(-18, 34, elevation + 1, 14, 1.3, 1.7, nickel);
	}
	block(-18, 38, head - 4, 29, 8, 9, iron);
	block(-18, 42.5, head - 3, 25, 2, 6, pose ? brass : pewter);
	box(-18, 44, head - 1.4, 19, 1.2, 3, lamp(pose ? indexed ? 0x77ffe1 : 0xffdf92 : 0xa5b8ba));
}

const cobalt = 0x344a62;
// The shared return apron is below and in front of this raised
// receiving rack. Tickets can wait here while an earlier page leaves.
function inbox({ block, post, shaft, strut, box }) {
	const [x, z, h] = intake;
	// A column of carriers travels on two nickel guides, supported by
	// shoes on the rear of the rack. Clear the point of the cone below.
	for (const side of [-1, 1]) {
		const u = x + side * 10;
		block(u, z - 12, h + 1, 4, 5, 63, navy);
		block(u, z - 9, h + 1, 1.8, 1.2, 62, nickel);
		for (const level of [h + 2, h + 31, h + 60])
			block(u, z - 8.25, level, 3.5, 1.4, 2, brass);
	}
	block(x, z - 12, h + 64, 26, 5, 2, pewter);
	block(x, z - 12, h + 66, 18, 4, 0.9, ivory);
	block(x + 1, z, 0, 31, 32, 3, iron);
	for (const side of [-1, 1]) {
		const u = x + 12 * side;
		post(u, z + 12, 3, 2.6, h - 6, nickel);
		strut([u, z + 12, 3], [u, z - 11, h - 5], 1.8, pewter);
		block(x, z + 14 * side, h - 7, 34, 4, 7, blue);
		block(x, z + 14 * side, h, 35, 4, 1.1, ivory);
		block(x + 14 * side, z, h - 7, 4.2, 26, 7, navy);
		for (let i = -1; i <= 1; i++) post(u, z + i * 12, h, 1.4, 1.5, brass);
	}
	block(x, z, h - 5, 24, 24, 2, dark);
	for (let i = -2; i <= 2; i++) shaft(x + i * 4, z, h - 2, 1.9, 21, i % 2 ? nickel : pewter);
	box(x, z + 16.2, h - 4.8, 19, 1, 3.2, lamp(0xbbe9d1));
}

function belt({ block, post, shaft, box }, pose) {
	// One half-tile wide load. The last pair of rails surrounds the
	// recessed sending shoe rather than crossing through its opening.
	block(offset, 66, 0, 33, 65, 6, dark);
	block(offset, 66, 6, 31, 62, 2, navy);
	// The slatted sending shoe rises to the rollers for the package,
	// then withdraws into its dark surround as the door closes.
	block(offset, end, 6.8, 24, 24, 1.4, dark);
	const lift = [0, 0, 2, 5, 5, 2][pose];
	for (let i = -2; i <= 2; i++)
		shaft(offset, end + i * 4, 4.4 + lift, 1.65, 21, i % 2 ? nickel : pewter, true);
	if (!lift) {
		for (const s of [-1, 1]) {
			block(offset, end + s * 6, 8.4, 23, 11, 1.3, iron);
			block(offset, end + s * 2, 9.7, 16, 1.4, 0.45, nickel);
		}
	}
	for (const side of [-1, 1]) {
		const x = offset + side * 14.5;
		block(x, 68, 4, 4.5, 58, 6, blue);
		block(x, 68, 10, 4.5, 58, 1.3, nickel);
		for (const z of [44, 69, 94]) post(x, z, 11.3, 1.6, 0.85, iron);
		for (let j = 0; j < 5; j++) {
			const z = 49 + 9 * j;
			box(x, z, 11.45, 3, 5.7, 0.5, lamp(pose && (pose - 1) % 5 === j ? 0x9ffff1 : 0x447682));
		}
	}
	for (let i = 0; i < 7; i++) {
		const z = 41 + 4 * i;
		shaft(offset, z, 9.3, 1.75, 24, pose && (i - pose) % 3 === 0 ? ivory : i % 2 ? nickel : pewter, true);
	}
	block(offset, 96, 2, 25, 3, 6, iron);
	block(offset, 96, 8, 23, 3, 2, nickel);
	box(offset, 97.8, 4, 15, 1, 2, lamp(pose ? 0x81f2d4 : 0x489b96));
}

// Each plate translates in a straight vertical channel behind the
// cargo. Its resting centre and the ticket foot share the same origin.
export function waitingFork(reverse) {
	return releaseFrame(({ block, shaft }, count, _, scene) => {
		const first = count();
		const [x, z, h] = intake;
		for (const side of [-1, 1]) {
			const u = x + side * 10;
			block(u, z - 10, h - 3.5, 5, 6, 5, enamel);
			block(u, z + 1, h - 2.8, 4, 17, 2.8, nickel);
			shaft(u, z + 10, h - 1.5, 1.6, 1.4, brass);
		}
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 208, 176, 104, 122, 6).data;
}

export function tableReader(scan, feed, indexed, reverse) {
	return releaseFrame((m, count, _, scene) => {
		tableHousing(m);
		const first = count();
		if (scan >= 0) reader(m, scan, indexed);
		if (feed >= 0) {
			inbox(m);
			belt(m, feed);
		}
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 208, 176, 104, 122, 6).data;
}

export function collator(slot, writing, reverse) {
	return releaseFrame((m, count, _, scene) => {
		tableHousing(m);
		reader(m, 0, false);
		inbox(m);
		belt(m, 0);
		const first = count();
		registerBank(m, slot, writing);
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 208, 176, 104, 122, 6).data;
}
