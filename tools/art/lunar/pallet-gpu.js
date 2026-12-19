// Water-cooled inference engine. The sockets register on a one-tile pitch.
// Their two near jaws slide in front of the independent half-tile carton.
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, lamp, mint, ivory, panel, tau } from './mechanics.js';

const enamel = 0x318067, copper = 0xc87c4a, blue = 0x59bcff;
const tile = 24 * Math.SQRT2;
const feeder = [-1.5, 1];
const output = [-1.5, 0.5];
const socketHeight = 8 / Math.sqrt(1 - (14 / 24) ** 2);

export function gpuMounts() {
	return { feeder, output };
}

function sideSocket(m, [u, v]) {
	const x = u * tile, z = v * tile, h = socketHeight;
	// Seat the connector on the lower corner, outside the cooling loop.
	// The shared fiber jack meets the black centre of the nickel collar.
	m.block(x + 5.5, z, h - 5, 11.8, 13, 10.8, iron);
	m.block(x + 0.1, z, h - 4.2, 1.4, 11.2, 8.4, pewter);
	m.block(x - 0.7, z, h - 2.3, 0.8, 6.6, 4.6, dark);
	for (const d of [-4.2, 4.2]) m.shaft(x - 0.9, z + d, h, 1, 0.85, nickel, true);
}

function chassis(m, phase) {
	m.plate(91, 0, dark, 3);
	m.plate(89, 3, nickel, 2);
	m.plate(88, 5, iron, 14);
	m.plate(89, 19, enamel, 3);
	m.plate(86, 22, pewter, 1);
	m.plate(80, 23, dark, 1);
	// The fin combs run into a pair of painted end caps at each corner.
	for (let x = -29; x <= 29; x += 4) {
		m.block(x, 44.25, 7.1, 2.2, 2.2, 9.8, pewter);
		m.block(44.25, x, 7.1, 2.2, 2.2, 9.8, pewter);
	}
	for (const x of [-36, 36]) {
		m.block(x, 43.5, 5.5, 8, 3.6, 13, enamel);
		m.block(43.5, x, 5.5, 3.6, 8, 13, enamel);
		m.shaft(x, 45.2, 12, 1.6, 1.2, nickel);
		m.shaft(45.2, x, 12, 1.6, 1.2, nickel, true);
	}
	sideSocket(m, feeder);
	sideSocket(m, output);
	// The cooling loop stays behind the live sockets. Leave the bare
	// lower apron clear for the separate fiber fittings.
	for (let i = 0; i < 2; i++) {
		const r = 37 + 4 * i, h = 46 + 8 * i, z = -5 + 8 * i;
		m.tube([[-27, -r, h], [-34, -r, h], [-r, -30, h], [-r, z - 8, h],
			[-r, z, h - 6], [-r, z, 26]], 1.8, copper);
		m.block(-r, z, 22, 6.1, 7, 4.7, iron);
		m.post(-r, z, 26, 2.5, 4.2, nickel);
	}
	for (const x of [-19, 19]) {
		m.profile(panel(0, 23, 37, 46, 11), x, -44, 23, 8, enamel);
		m.shaft(x, -35, 52, 15.7, 2.2, nickel);
		m.shaft(x, -33.8, 52, 14, 1, dark);
		m.ring(x, -32, 52, 13.8, 1.1, iron, 'z');
		for (let n = 0; n < 5; n++) {
			const a = (n + phase / 8) * tau / 5;
			const u = Math.sin(a), v = Math.cos(a);
			m.strut([x + 2 * u, -32.3, 52 + 2 * v],
				[x + 10 * u + 2 * v, -32.3, 52 + 10 * v - 2 * u], 1.15, nickel, 12, 2.4);
		}
		m.shaft(x, -31, 52, 4, 3.1, enamel);
		m.shaft(x, -29.2, 52, 1.9, 0.7, ivory);
	}
}

function seat(m, kind, rise) {
	m.block(0, 0, 24, 31, 31, 1.6, iron);
	m.block(0, 0, 25.6, 29, 29, 1.2, dark);
	if (kind === 'blank') {
		// Flush dust cover with a recessed pull. An unfitted bay has no jaws.
		m.block(0, 0, 26.8, 25, 25, 0.6, 0x34414f);
		m.block(0, 2, 27.4, 12, 3, 0.3, dark);
		return;
	}
	const failed = kind === 'failed';
	m.block(0, 0, 26.8, 28, 28, 2.3, failed ? iron : enamel);
	for (const j of [-13, 13]) {
		m.block(j, -12.5, 29.1, 3.5, 4, 4, nickel);
		m.block(-12.4, j + 0.7, 29.1, 4, 3, 2.1, pewter);
	}
	if (failed) {
		m.block(0, 0, 29.1, 22, 22, 0.4, dark);
		// Two red lockout bars bridge the disabled opening.
		for (const sign of [-1, 1])
			m.block(0, 0, 30.6 + sign, sign > 0 ? 22 : 5, sign < 0 ? 22 : 5, 1.9, 0xe73128);
		m.post(0, 0, 33.5, 2.2, 1.4, dark);
		m.drum(0, 0, 34.9, 1.7, 0.65, lamp(0xffba73));
	} else {
		const top = rise / Math.sqrt(1 - (14 / 24) ** 2);
		m.block(0, 0, 29.1, 22, 22, 0.4, dark);
		if (top > 31.4) {
			m.post(0, 0, 29.5, 7.4, top - 31.4, pewter);
			m.block(0, 0, top - 3.4, 18.4, 18.4, 2.15, iron);
			for (let u = -6.5; u <= 6.5; u += 3.25) m.shaft(u, 0, top - 1.3, 1.3, 17.5, nickel);
		}
	}
}

// The prefill clamp closes around the carton. One face lights up at
// decode start and the four contacts on the other advance with work.
function jaws(m, kind, pose) {
	const step = kind === 'prefill' ? pose / 5 : kind === 'decode' ? 1
		: kind === 'release' ? Math.max(0, 1 - pose / 4) : 0;
	const d = 14.4 - step * 2.9, h = 29 + step;
	const fixed = kind !== 'prefill' && kind !== 'decode';
	for (let side = 0; side < 2; side++) {
		function bar(u, v, y, width, depth, height, color) {
			const x = side ? v : u, z = side ? u : v;
			return m.box(x, z, y, side ? depth : width, side ? width : depth, height, color);
		}
		for (const u of [-7, 7]) bar(u, d, 27.2, 4, 3.5, h - 26.7, pewter);
		bar(0, d, h, 19, 4.3, 5, iron);
		bar(0, d, h + 5, 19.5, 3.6, 0.9, fixed ? nickel : ivory);
		if (kind === 'prefill' || (kind === 'decode' && !side)) {
			bar(0, d + 2.3, h + 0.35, 17.6, 1.2, 4.4, lamp(kind === 'prefill' ? blue : mint));
		} else {
			for (let i = 0; i < 4; i++) {
				const n = 4 - i;
				const light = kind === 'decode' && n <= pose;
				const tint = kind === 'ready' ? copper : dark;
				bar(4.6 * (i - 1.5), d + 2.35, h + 0.5, 3.6, 1, 4, light ? lamp(mint) : tint);
			}
		}
	}
}

// The outer two flags face away from the other working slots. The near
// flag swings over the sill, keeping the left neighbour's lamps visible.
function flag(m, pose) {
	const right = pose === 1, near = pose === 2;
	const x = near ? -8 : -12;
	const z = near ? 20 : 13;
	const y = near ? 22 : 43;
	if (near) m.strut([-12, 13, 30], [x, z, 29], 1.3, nickel);
	else m.post(right ? z : x, right ? x : z, 30, 1.2, 17, nickel);
	function tab(dx, dz, dy, w, d, h, paint) {
		if (right) m.box(z + dz, x + dx, y + dy, d, w, h, paint);
		else m.box(x + dx, z + dz, y + dy, w, d, h, paint);
	}
	tab(0, 0, 0, 11.8, 2.8, 13, dark);
	tab(0, 0.9, 1, 10.2, 2, 10.7, lamp(ivory));
	for (const dy of [2.3, 5.6, 8.9]) tab(2.8, 2, dy, 1.9, 0.6, 1.6, lamp(0x217a74));
}

export function gpuFrame(kind, pose, rise, matte, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (kind === 'base') chassis(m, pose);
		else if (kind === 'flag') flag(m, pose);
		else {
			seat(m, kind, rise);
			const front = count();
			if (kind !== 'blank') jaws(m, kind, pose);
			if (matte) for (let i = start; i < count(); i++) scene.children[i].material = lamp(i < front ? 0 : 0xffffff);
		}
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
