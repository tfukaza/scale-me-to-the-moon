// Field-replaceable Node.js modules. The bays and the turret on the service
// spine share a flush mounting plane. No stretching or re-projection at runtime.
import { Shape } from 'three';
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { lamp, panel, tau } from './mechanics.js';
import { rollerSteel } from './pallet-cutaway.js';

const ink = 0x141c24,
	iron = 0x313a40,
	slate = 0x4b575b,
	steel = 0x737f80,
	nickel = 0xbac3bd,
	chalk = 0xe6e3ce,
	pine = 0x23483e,
	sage = 0x417158,
	green = 0x70a586,
	carmine = 0xa1433e;
const blue = 0x447eab,
	aubergine = 0x84678c,
	ocean = 0x367987,
	jade = 0x449573;

const pitch = 24 * Math.SQRT2;
const elevation = Math.cos(Math.asin(7 / 12));
const loopHub = -36;

// Four native tiles per side, matching four half-tile steps from the
// center to each fiber jack. Service chambers retain their full pitch.
function foundation(m, frontWell, bare = false, printer = false) {
	const span = pitch * 4;
	for (const [width, h, tint, depth] of [
		[span - 5, -13, ink, 3],
		[span - 2, -11, slate, 1.5],
		[span - 3, -9.5, pine, 7],
		[span, -4, steel, 1.5],
		[span, -2.5, ink, 1.5],
		[span - 2, -1, nickel, 1],
		[span - 6, 0, iron, 0.4],
	]) m.plate(width, h, finish(tint), depth);
	// Square corner shoes reach the grid vertices beyond the beveled trim.
	for (const a of [-1, 1]) for (const b of [-1, 1])
		m.block(a * (span / 2 - 4), b * (span / 2 - 4), -12, 8, 8, 10, steel);
	for (let i = 0; i < 4; i++)
		for (let j = 0; j < 4; j++)
			m.block((i - 1.5) * pitch, (j - 1.5) * pitch, 0.4, pitch - 1.4, pitch - 1.4,
				0.45, (i + j) % 2 ? 0x354742 : 0x33413e);
	for (const side of [false, true]) {
		const wall = (u, v, y, w, d, h, c) =>
			side ? m.block(v, u, y, d, w, h, c) : m.block(u, v, y, w, d, h, c);
		for (let k = 0; k < 4; k++) {
			const u = (k - 1.5) * pitch;
			wall(u, 66.8, -9.5, 29, 1, 5.5, sage);
			for (const du of [-11, 11]) wall(u + du, 67.3, -7.5, 1.5, 0.6, 1.5, steel);
			if (k === 1 || k === 2) {
				wall(u, 67.5, -9, 18, 1, 4.5, ink);
				for (let n = -2; n <= 2; n++) wall(u + 3.6 * n, 67.8, -9, 1.4, 0.6, 4.5, slate);
			}
			for (const sign of [-1, 1]) {
				const v = sign * 63;
				wall(u, v, 0.86, 28, 8, 1.1, slate);
				wall(u, v, 1.96, 27.5, 6, 0.8, k % 2 ? sage : 0x627570);
				for (const du of [-10, 10]) {
					const x = side ? v : u + du, z = side ? u + du : v;
					m.post(x, z, 2.76, 1.5, 0.55, iron);
					m.post(x, z, 3.31, 0.75, 0.3, nickel);
				}
			}
		}
		for (const u of [-62, -34, 34, 62]) {
			wall(u, 66, -11, 5, 2.8, 10, iron);
			wall(u, 67.3, -10, 3, 1.6, 10, steel);
			wall(u, 67.3, -3, 3, 1.8, 1.2, nickel);
		}
		if (bare) continue;
		wall(-24, -60, 3.9, 64, 11, 2, pine);
		wall(-24, -60, 5.9, 59, 9, 0.8, ink);
		for (let i = -6; i <= 6; i++) wall(-24 + i * 4.5, -60, 6.7, 2, 8, 1, steel);
	}
	if (bare) return;
	const hub = frontWell ? loopHub : -42;
	if (frontWell) {
		// The loop's fixed race and both service conduits share this hub.
		m.hex(hub, hub, 0.85, 23, 3.5, ink).rotation.y = Math.PI / 4;
		m.hex(hub, hub, 4.35, 22, 5, pine).rotation.y = Math.PI / 4;
		m.hex(hub, hub, 9.35, 22.3, 1.5, steel).rotation.y = Math.PI / 4;
	} else fan(m);
	for (const sign of [-1, 1]) {
		const port = sign * pitch;
		m.tube(
			[
				[hub, hub, 8],
				[port < 0 ? -62 : hub, port > 0 ? -62 : hub, 8],
				[port < 0 ? -62 : 0, port > 0 ? -62 : 0, 6],
				[port < 0 ? -62 : 29, port > 0 ? -62 : 29, 6],
				[port, -port, 4],
			],
			2.1,
			steel,
		);
		well(m, port, -port, !frontWell);
		if (frontWell) continue;
		// Two-stage steel jack. Its lip meets the centerline of the patch lead.
		const d = ((22 + 6 * elevation) * Math.SQRT1_2 * 12) / 7;
		m.post(port + d, -port + d, 1, 10, 2.2, ink);
		m.post(port + d, -port + d, 3.2, 8.9, 2.8, steel);
		m.post(port + d, -port + d, 6, 7, 0.9, nickel);
		m.post(port + d, -port + d, 6.9, 5, 0.45, ink);
	}
	// Two full tiles along +X from the left well and +Z from the right.
	// The diagonal contacts now meet directly, without patch jacks.
	if (frontWell && !printer) well(m, pitch, pitch);
	else returnBed(m);
}

// The fixed pair feeds the common printer on two short, independent
// roller channels. Each mouth starts under the tool's inboard fitting.
function returnBed(m) {
	for (const swap of [false, true]) {
		const point = (u, v, y) => swap ? [v, u, y] : [u, v, y];
		const rail = (v, y, d, thickness, c) =>
			m.block(...point(5, pitch + v, y), swap ? d : 29, swap ? 29 : d, thickness, c);
		rail(0, 1, 31, 6.3, iron);
		rail(0, 7.3, 29, 1.2, steel);
		rail(0, 8.5, 25, 0.5, ink);
		for (let i = -2; i <= 2; i++)
			m.shaft(...point(5 + i * 4.7, pitch, 9), 1.55, 21.5, rollerSteel(i), swap);
		for (const side of [-1, 1]) {
			rail(11.4 * side, 9, 1.7, 1.55, chalk);
			rail(14 * side, 8.5, 3, 3.5, iron);
			rail(14 * side, 12, 3.24, 1, steel);
		}
	}
	// One low hoist below the ticket rollers. Its extended cast foot
	// fills the center of the deck without hiding the two fiber jacks.
	m.block(pitch, pitch, 1, 33, 33, 6.6, iron);
	m.block(pitch, pitch, 7.6, 32, 32, 1.5, steel);
	m.block(pitch, pitch, 9.1, 29, 29, 1, nickel);
	m.block(pitch, pitch, 10.1, 25, 25, 0.6, ink);
	for (const side of [-1, 1]) {
		m.strut([pitch - side * 4 - 3, pitch + side * 4 - 3, 10.65], [pitch + 3, pitch + 3, 10.65], 1.3, chalk);
		m.shaft(pitch, pitch + side * 9, 11, 1.15, 19, slate, true);
	}
	// Guide the printer carriage between the two shoulders. Its near end
	// disappears under the circular bearing rather than behind the cables.
	const guide = (u, v, y, w, d, depth, color) =>
		m.block(u + v, u - v, y, w, d, depth, color).rotation.y = Math.PI / 4;
	guide(51, 0, 1.2, 24, 26, 5.8, iron);
	guide(51, 0, 7, 21, 25, 1.5, ink);
	for (const side of [-1, 1]) guide(51, side * 6.3, 8.5, 2.1, 25, 1.3, nickel);
	for (const u of [46.5, 49.8, 53.1, 56.4]) guide(u, 0, 8.5, 15.5, 2.7, 1.2, steel);
}

// Keep the closed two-socket plinth and its existing disconnect.
function fan(m) {
	for (const [h, r, depth, c] of [
		[1, 19, 4, ink],
		[5, 18, 2.5, steel],
		[7.5, 17, 10, pine],
		[17.5, 18, 2, nickel],
		[19.5, 17, 3, sage],
		[22.5, 13, 1, pine],
		[23.5, 11, 1, ink],
	])
		m.hex(-42, -42, h, r, depth, c).rotation.y = Math.PI / 4;
	for (const side of [-1, 1]) {
		const d = side * 15;
		m.post(-42 + d, -42 - d, 1, 4, 10, pine);
		m.post(-42 + d, -42 - d, 11, 3.9, 1.2, steel);
		m.post(-42 + d, -42 - d, 12.2, 2.5, 1.2, nickel);
	}
	for (const n of [-1, 0, 1]) m.block(-31.2, -31.2, 12 + n * 2.7, 12, 1, 1.2, steel).rotation.y = Math.PI / 4;
	m.post(-42, -42, 24.5, 4.5, 1, nickel);
	for (let i = 0; i < 8; i++) {
		const a = (tau * i) / 8;
		m.block(-42 + 7 * Math.sin(a), -42 + 7 * Math.cos(a), 24.5, 3.5, 5, 1, steel).rotation.y = a + 0.4;
	}
}

// One event-loop head per editable Node.js deck. The six-sided shuttle
// lifts on paired guides to let the counterweights circle the spindle.
function spindle(m, phase, badge) {
	const hub = loopHub;
	const lift = [0, 1.5, 3.5, 5, 3.5, 1.5, 0][phase];
	const turn = [0, 0.04, 0.2, 0.5, 0.8, 0.96, 0][phase] * Math.PI;
	const center = 30 + lift;
	const yaw = Math.PI / 4;
	const rake = Math.PI / 9;
	const leaf = 0x5db66f;
	const enamel = 0x247346;
	const rim = 0x9bdaa4;
	for (const [h, r, height, c] of [
		[10.85, 22, 2, enamel],
		[12.85, 21.6, 1, leaf],
		[13.85, 19.8, 0.6, ink],
	])
		m.hex(hub, hub, h, r, height, c).rotation.y = yaw;
	m.ring(hub, hub, 14.5, 15, 0.78, steel);
	m.post(hub, hub, 14.45, 10, 2.8, pine);
	m.post(hub, hub, 17.25, 8.8, 1.5, nickel);
	// Keep the ram inside the bevel of the inclined badge at bottom dead center.
	if (phase !== 6) m.post(hub, hub, 18.75, 5.2, 9 + lift, iron);
	for (const sign of [-1, 1]) {
		const a = yaw + Math.PI / 2 + turn;
		const x = hub + sign * 15 * Math.sin(a);
		const z = hub + sign * 15 * Math.cos(a);
		m.hex(x, z, 14.7, 4.6, 2.8, steel).rotation.y = a;
		m.hex(x, z, 17.5, 4.35, 1.2, phase && phase !== 6 ? rim : sage).rotation.y = a;
		m.post(x, z, 18.7, 1.85, 0.7, ink);
		const offset = sign * 6;
		m.post(hub + offset, hub - offset, 15, 2.4, 4.3, pine);
		m.post(hub + offset, hub - offset, 19.3, 2.2, 1.2, steel);
		if (phase !== 6) m.post(hub + offset, hub - offset, 20.5, 1.45, 8 + lift, nickel);
	}
	if (phase === 6) return;
	// The tool face leans back in its yoke. Both raised letters are
	// continuous castings in that same plane, including their bevel.
	for (const [r, d, c] of [
		[15, 6, pine],
		[14.2, 6.8, leaf],
		[13.4, 7.4, rim],
		[12, 8, enamel],
	]) {
		const plate = m.hex(hub, hub, center - d / 2, r, d, c);
		plate.rotation.set(Math.PI / 2 - rake, yaw, 0, 'YXZ');
	}
	const offset = 3.95 * Math.SQRT1_2 * Math.cos(rake);
	for (const points of badge === 'nginx' ? [
		[[-6, -6], [-6, 6], [-3, 6], [3, -1.7], [3, 6], [6, 6], [6, -6], [3, -6], [-3, 1.7], [-3, -6]],
	] : [
		[[-4, 5], [-1.6, 5], [-1.6, -3.6], [-3, -5], [-6.5, -5], [-8, -3.5], [-8, -1], [-5.8, -1], [-5.8, -3], [-4, -3]],
		[[1, 4], [2, 5], [7.5, 5], [7.5, 3], [3.3, 3], [3.3, 1], [6.7, 1], [8, 0], [8, -4], [7, -5], [1, -5], [1, -3], [5.7, -3], [5.7, -1], [2.2, -1], [1, 0]],
	]) {
		const shape = new Shape();
		shape.moveTo(...points[0]);
		for (let i = 1; i < points.length; i++) shape.lineTo(...points[i]);
		shape.closePath();
		const letter = m.profile(shape, hub + offset, hub + offset, center + 3.95 * Math.sin(rake), 1.2, chalk);
		letter.rotation.set(-rake, yaw, 0, 'YXZ');
	}
}

// A short-stroke equalizer joins the two optical return channels at
// the nose of the NGINX chassis. It has no CPU bed or receipt printer.
function equalizer(m, phase) {
	const blocked = phase === 11;
	const lift = blocked ? 0 : phase * 1.25;
	const beam = (u, v, y, w, d, h, color) =>
		m.block((u + v) * Math.SQRT1_2, (v - u) * Math.SQRT1_2, y, w, d, h, color).rotation.y = Math.PI / 4;
	for (const [r, y, d, c] of [[29, 3.6, 3, ink], [28, 6.6, 1.8, nickel], [26, 8.4, 5, pine], [25, 13.4, 1, steel]])
		m.hex(0, 0, y, r, d, c).rotation.y = Math.PI / 4;
	beam(0, 0, 14.4, 40, 16, 1.2, iron);
	beam(0, 0, 15.6, 23, 8, 1, ink);
	for (const s of [-1, 1]) {
		const x = s * 12, z = -x;
		m.post(x, z, 15.6, 6.4, 2.2, nickel);
		m.post(x, z, 17.8, 5.6, 5, sage);
		m.post(x, z, 22.8, 6, 1.5, steel);
		m.post(x, z, 24.3, 3.2, 2.7 + lift, nickel);
		m.post(x, z, 27 + lift, 5, 3, pine);
		m.drum(x, z, 30 + lift, 3.7, 0.8, lift ? lamp(0x91f0dc) : finish(slate));
		beam(0, s * 11, 14.4, 29, 3, 1.5, iron);
		beam(0, s * 11, 15.9, 27, 2, 0.9, nickel);
	}
	beam(0, 0, 26 + lift, 27, 5, 3.4, steel);
	beam(0, 0, 29.4 + lift, 21, 4, 1, blocked ? carmine : sage);
	beam(0, 0, 17.2 + lift, 13, 4, 8.8, blocked ? carmine : pine);
	if (blocked) beam(0, 0, 31, 24, 6, 2.7, carmine);
	else if (lift) {
		for (const s of [-1, 1]) m.strut([0,0,16.7], [s * 3.5, -s * 3.5, 16.7 + lift], 1.4, nickel);
	}
}

// Unoccupied docks have contacts under a recessed, stamped hatch.
function well(m, x, z, fixed = false) {
	// A full-pitch mounting flange belongs to the fixed chassis. Keeping
	// it here lets both moving heads retain the compact service cell.
	const span = 2 * pitch;
	const plate = (h, w, depth, c) => m.block(x, z, h, w, w, depth, c);
	plate(0.85, fixed ? span + 1.5 : 56, 1.5, ink);
	plate(2.35, fixed ? span + 0.5 : 52, 0.7, steel);
	plate(3.05, fixed ? span : 49, 0.6, ink);
	plate(3.65, fixed ? span - 2 : 45, 0.55, fixed ? iron : 0x263737);
	if (fixed) {
		for (const s of [-1, 1]) {
			// The shell rests on this thicker skirt. Cast bearing blocks
			// fill the corners while leaving the spring contacts accessible.
			m.block(x + s * 30, z, 4.2, 5, 65, 3, slate);
			m.block(x, z + s * 30, 4.2, 55, 5, 3, slate);
			m.block(x + s * 30, z, 7.2, 3, 53, 0.8, steel);
			m.block(x, z + s * 30, 7.2, 53, 3, 0.8, steel);
			for (const t of [-1, 1]) {
				m.block(x + 29 * s, z + 29 * t, 7.2, 7, 7, 2.8, steel);
				m.post(x + 29 * s, z + 29 * t, 10, 1.8, 0.85, ink);
			}
		}
	}
	for (const k of [-1, 1]) {
		m.block(x + k * 19, z, 4.2, 4, 31, 0.6, ink);
		for (let j = -3; j <= 3; j++) m.block(x + k * 19, z + j * 4, 4.8, 3, 2, 0.6, nickel);
		m.block(x, z + k * 23, 3.65, 17, 2.5, 1, green);
	}
	for (const width of [5, 20])
		m.block(x, z, 4.25, width, width === 5 ? 28 : 7, width === 5 ? 0.8 : 0.92, nickel).rotation.y = Math.PI / 4;
}

// Shared insert, guide rails, active lamp. The plate drops over the contacts.
// Each tool exposes a different working surface and retains its own silhouette.
function shoe(m, enamel, phase) {
	for (const [width, h, c, depth] of [
		[53, 3.5, ink, 2],
		[54, 5.5, steel, 1.6],
		[52, 7.1, iron, 5],
		[54, 12.1, enamel, 2],
		[53, 14.1, nickel, 1.2],
		[50, 15.3, ink, 1],
	])
		m.plate(width, h, finish(c), depth);
	for (const side of [false, true]) {
		for (const k of [-1, 1]) {
			const x = side ? 26.5 : k * 16,
				z = side ? k * 16 : 26.5;
			m.block(x, z, 7, side ? 2 : 4, side ? 4 : 2, 7, slate);
			m.shaft(x, z, 10, 1.3, 3, nickel, side);
		}
		for (let i = -2; i <= 2; ++i)
			m.block(side ? 26 : i * 4, side ? i * 4 : 26, 7.8, side ? 1 : 2.5, side ? 2.5 : 1, 3.5, ink);
	}
	m.box(24.5, 24.5, 8.4, 8, 3, 5, phase ? lamp(0x84ecc6) : finish(steel)).rotation.y = Math.PI / 4;
}

function parcel(m, x, z, h, stripe) {
	m.block(x, z, h, 14, 13, 8, nickel);
	m.block(x, z, h + 8, 15, 14, 1.7, chalk);
	for (const s of [-1, 1]) m.block(x + s * 4.5, z, h, 2.4, 14.5, 10, stripe);
}

// The front fitting is deliberately low. A receipt emerges between rollers.
// A tripped relay has a transverse red safety cover in place of a slip.
function reply(m, phase) {
	m.post(0, 0, 0, 15.5, 2.7, ink);
	m.post(0, 0, 2.7, 14.5, 3, steel);
	m.post(0, 0, 5.7, 13.8, 1, nickel);
	m.post(0, 0, 6.7, 11.8, 1, pine);
	m.block(0, 0, 7.7, 16, 8, 2, ink);
	for (const z of [-3, 3]) m.shaft(0, z, 10, 1.7, 15, steel, true);
	if (phase === -1) {
		m.block(0, 0, 11, 21, 9, 4, carmine);
		m.block(0, 0, 15, 14, 3, 0.8, chalk);
	} else if (phase) {
		const h = [0, 5, 11, 16, 15, 8][phase];
		m.block(0, 0, 9, 12, 1.5, h, chalk);
		for (let i = 0; i < h - 3; i += 3) m.block(-1, 1, 9 + h - i - 2, 8, 0.5, 1, sage);
		m.box(8, 3, 10, 3, 3, 2, lamp(0x8becbd));
	}
}

// Compact ticket printer bolted through the break in the nose rail. The paper
// feeds between two rollers. A cutoff latch caps the slot on a failed return.
function printer(m, phase) {
	for (const [y, r, h, c] of [
		[0, 11.5, 2.5, ink],
		[2.5, 10.5, 1.5, steel],
		[4, 10.5, 3, pine],
		[7, 10.8, 1, nickel],
		[8, 9, 0.8, iron],
	])
		m.post(0, 0, y, r, h, c);
	m.block(0, 0, 8.8, 14, 8, 0.8, ink);
	for (const side of [-1, 1]) {
		m.shaft(0, side * 2.9, 10, 1.3, 12.5, steel, true);
		m.post(side * 8, 0, 8.7, 1.45, 1.2, nickel);
	}
	if (phase === -1) {
		m.block(0, 0, 10.5, 15, 9, 3.5, carmine);
		m.block(0, 0, 14, 10, 2, 0.8, chalk);
	} else if (phase) {
		const height = [0, 4, 8, 11, 9, 6][phase];
		m.block(0, 0, 9.6, 10, 1.25, height, chalk);
		for (let n = 2; n < height - 1; n += 3)
			m.block(-0.5, 0.72, 9.6 + height - n, n === 2 ? 7 : 5, 0.4, 1.1, pine);
		m.drum(8, 0, 9.9, 1.35, 0.9, lamp(0x8bf7d8));
	}
}

// Punch-card reader. A U-frame traverses the guide rods and raises the
// matching card above its neighbours as the optical comb passes over.
function filter(m, phase) {
	shoe(m, blue, phase);
	const z = [-14, -12, -3, 6, 14, 1][phase];
	for (const side of [-1, 1]) {
		const x = side * 17;
		m.shaft(x, 0, 20, 1.8, 39, nickel);
		for (const end of [-18, 18]) {
			m.block(x, end, 16, 7.5, 5, 6, slate);
			m.post(x, end, 22, 1.2, 1, nickel);
		}
		m.block(x, z, 17, 10, 10, 9, iron);
		m.block(x, z, 26, 8, 9, 25, blue);
		m.block(x, z + 4.6, 28, 4, 1.3, 18, 0x8fbac9);
		m.block(x, z - 4.5, 32, 8, 2, 12, slate);
		m.shaft(x, z + 5, 24, 2, 1.6, nickel);
	}
	const arch = panel(0, 49, 44, 10, 3);
	m.profile(arch, 0, z - 4.5, 0, 9, blue);
	m.block(0, z, 50, 30, 10, 4, 0x6693af);
	m.block(0, z, 54, 24, 7, 0.7, 0x396188);
	for (let i = -2; i <= 2; i++) m.block(4 * i, z, 54.7, 1.6, 5.8, 0.6, ink);
	m.block(0, z + 4.8, 47, 27, 1, 4.5, ink);
	m.box(0, z + 5.4, 48, 23, 0.9, 2.5, phase ? lamp(0x9ae9ff) : finish(slate));
	for (const x of [-16, 16]) m.shaft(x, z + 4.7, 48, 1.35, 1, nickel);
	// Stagger the cards. The selected tab stays raised on the return pass.
	for (let k = -2; k <= 2; k++) {
		const h = k === 1 ? [9, 9, 11, 18, 19, 12][phase] : 9;
		m.block(0, k * 6, 16, 21, 4, h, k % 2 ? steel : slate);
		m.block(0, k * 6, 16 + h, 21, 4, 1.5, k === 1 ? 0xcce7ef : nickel);
		m.box(k * 3, k * 6, 17.5 + h, 6, 3, 1, k === 1 && phase ? lamp(0x7ecadf) : finish(blue));
	}
}

function assemble(m, phase) {
	shoe(m, aubergine, phase);
	const drop = [0, 0.5, 4, 13, 8, 1][phase],
		gap = [9, 9, 6, 3.5, 3.5, 9][phase];
	// Slotted press. The cylinder and T-shaped head telescope together.
	m.block(-4, -15, 15, 26, 12, 40, iron);
	m.profile(panel(-4, 37, 26, 42, 5), 0, -21, 0, 12, aubergine);
	for (let i = 0; i < 4; ++i) m.block(9, -15, 28 + i * 4, 2, 8, 2, ink);
	for (const x of [-14, 5]) {
		m.post(x, -9, 16, 2.5, 37, nickel);
		m.post(x, -9, 30, 3.5, 12, slate);
	}
	m.block(0, -4, 50, 20, 32, 9, aubergine);
	m.block(0, -4, 59, 16, 29, 1.8, 0xae95ac);
	m.post(0, 6, 46, 12, 12, ink);
	m.post(0, 6, 49, 13, 12, aubergine);
	m.post(0, 6, 60.5, 11.5, 2, nickel);
	m.post(0, 6, 62.5, 9, 1.5, slate);
	for (const angle of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) {
		m.post(10 * Math.sin(angle), 6 + 10 * Math.cos(angle), 62.5, 1, 1.1, iron);
	}
	// Fluted channels provide a fixed reference for the travelling die.
	m.post(0, 6, 50, 13.4, 1.5, nickel);
	m.post(0, 6, 54, 13.5, 1.8, 0x674d6c);
	m.post(0, 6, 57, 13.5, 1.8, 0x674d6c);
	m.post(0, 6, 64, 6, 1.5, iron);
	m.drum(0, 6, 65.5, 3.5, 0.8, phase ? lamp(0xe3b5d9) : finish(steel));
	m.post(0, 6, 42 - drop, 5, 5 + drop, nickel);
	m.post(0, 6, 40 - drop, 7, 3, slate);
	m.block(0, 6, 40 - drop, 17, 15, 2.5, nickel);
	m.tube(
		[
			[-4, -20, 18],
			[-10, -21, 41],
			[-9, -18, 48],
			[-10, 0, 53],
			[0, 6, 53],
		],
		1.9,
		steel,
	);
	m.block(0, 6, 16, 34, 18, 2, slate);
	for (const k of [-1, 1]) {
		m.block(k * (gap + 6), 6, 18, 5, 16, 9, aubergine);
		m.block(k * (gap + 6), 6, 27, 5, 16, 1.5, nickel);
		m.shaft(k * (gap + 6), 14, 23, 1.25, 1.5, steel);
		if (phase === 1 || phase === 2 || phase === 3) {
			m.block(k * gap, 6, 18, 6.7, 13, 8, k === -1 ? steel : nickel);
			m.block(k * gap, 6, 26, 6.7, 13, 1, chalk);
		}
	}
	if (phase === 4 || phase === 5) parcel(m, phase === 4 ? 0 : 6, 6, 18, aubergine);
}

// A write feeds a cartridge onto the carriage and into the open rack.
function store(m, phase) {
	shoe(m, ocean, phase);
	m.block(0, -11, 16, 40, 16, 39, pine);
	m.profile(panel(0, 36, 41, 42, 4), 0, -19, 0, 15, ocean);
	m.block(0, -3.5, 20, 32, 2, 31, ink);
	m.block(0, -12, 56, 32, 12, 2, steel);
	for (let i = 0; i < 6; i++) m.block(-10 + 4 * i, -12, 58, 2, 9, 0.6, ink);
	for (let i = 0; i < 4; i++) {
		const h = 22 + i * 7;
		// A double-height opening clears the lid and its two straps.
		if ((i === 1 || i === 2) && phase !== 5) continue;
		m.block(0, -2, h, 28, 3, 5.5, steel);
		m.block(0, -0.5, h + 4.5, 28, 1, 1.5, nickel);
		m.block(11, -0.5, h + 1, 4, 2, 2, ocean);
	}
	for (const z of [-16, -7]) {
		m.post(20, z, 19, 1.2, 29, steel);
		m.post(20, z, 47, 1.75, 3, nickel);
	}
	const lift = [17, 17, 20, 24.5, 24.5, 20][phase];
	for (const x of [-15, 15]) {
		m.post(x, 9, 16, 1.8, 30, nickel);
		m.post(x, 9, 45, 2.4, 3, slate);
		m.block(x, 9, lift, 6, 7, 5, ocean);
		m.block(x, 13, lift + 2, 5, 1, 2, nickel);
	}
	m.block(0, 9, lift, 32, 16, 3, iron);
	// The rollers rise with the carriage and meet the open drawer.
	m.block(0, 9, lift + 3, 25, 17, 1, nickel);
	m.block(0, 9, lift + 4, 21, 16, 0.4, ink);
	for (let i = -1; i <= 1; i++)
		m.shaft(0, 9 + i * 4.7, lift + 4.45, 1.55, 19, i ? steel : slate, true);
	for (const side of [-1, 1]) m.block(11.4 * side, 9, lift + 4, 1.7, 16, 2, nickel);
	if (phase > 0 && phase < 5) parcel(m, 0, [0, 18, 13, 9, 1][phase], lift + 6, ocean);
}

// The left reader scans an empty request. Only the returning edition
// drives the right head. The one real copy rides the outboard blue tray,
// never a second, permanent copy baked into the idling tool.
function clone(m, phase, route) {
	const output = route === 'return';
	shoe(m, jade, phase);
	m.block(0, -13, 16, 39, 12, 13, pine);
	for (const side of [-1, 1]) {
		const x = side * 10;
		m.post(x, -11, 25, 5.5, 21, steel);
		m.post(x, -11, 28, 7.2, 15, jade);
		m.post(x, -11, 43, 7, 1.5, nickel);
		m.block(x, -2, 39, 11, 20, 6, sage);
		const active = (side > 0) === output;
		const k = active ? [0, 5, 11, 13, 8, 2][phase] : 0;
		m.post(x, 7, 36 - k, 4.5, 5 + k, nickel);
		m.post(x, 7, 36, 8.6, 10, jade);
		m.post(x, 7, 37, 8.8, 1.2, steel);
		m.post(x, 7, 43, 9.15, 1.3, pine);
		m.post(x, 7, 46, 8.8, 1, nickel);
		m.post(x, 7, 47, 6, 1, pine);
		m.drum(x, 7, 48, 4.5, 1, k > 4 ? lamp(0x8afada) : finish(green));
		m.post(x, 7, 34 - k, 6.5, 2, steel);
		m.drum(x, 7, 33 - k, 5.6, 1.2, k > 4 ? lamp(0xb1ffe5) : finish(sage));
		m.block(x, 10, 16.3, 18.5, 25, 1, steel);
		m.block(x, 10, 17.3, 16, 24, 1, ink);
		// Recessed glass between the runners catches the descending lens.
		for (const rail of [-7, 7]) m.block(x + rail, 10, 18.3, 1.7, 24, 1.1, nickel);
		for (const z of [15.5, 20.2]) m.shaft(x, z, 18.3, 1.1, 12, steel, true);
		m.box(x, 7, 18.3, 9, 13, 0.8, k > 4 ? lamp(0x8afada) : finish(sage));
	}
}

// Bypass loop. No package is made, so the telltale runs back to its inlet.
function echo(m, phase) {
	shoe(m, steel, phase);
	for (const x of [-12, 12]) {
		m.post(x, 0, 16, 8.5, 5, slate);
		m.post(x, 0, 21, 7, 2, nickel);
		m.block(x, 15, 16.3, 17, 15, 1, steel);
		m.block(x, 15, 17.3, 14, 14, 0.7, ink);
		for (const k of [-1, 1]) {
			m.block(x + 7 * k, 15, 18, 1.7, 14, 1.5, nickel);
			m.strut([x + 4 * k, 15 - Math.sign(x) * 4, 18], [x, 15 + Math.sign(x) * 2, 18], 1.2, chalk);
		}
	}
	for (const x of [-12, 12]) {
		m.post(x, 0, 23, 6.5, 1.6, sage);
		m.post(x, 0, 24.6, 6.1, 1.6, nickel);
	}
	m.tube(
		[
			[-12, 0, 22],
			[-12, 0, 35],
			[-10, 0, 40],
			[0, 0, 44],
			[10, 0, 40],
			[12, 0, 35],
			[12, 0, 22],
		],
		4.7,
		steel,
	);
	for (const [i, [x, y]] of [
		[-12, 27],
		[-11, 37],
		[0, 44],
		[11, 37],
		[12, 27],
	].entries()) {
		m.shaft(x, 4.4, y, 4.2, 1.7, iron);
		if (i + 1 === phase) m.shaft(x, 4.4, y, 5.8, 1.5, jade);
		const dot = m.drum(
			x,
			5.4,
			y - 0.5,
			i + 1 === phase ? 4 : 2.4,
			1,
			i + 1 === phase ? lamp(0x93f2d7) : finish(nickel),
		);
		dot.rotation.x = Math.PI / 2;
	}
}

// A duplex optical switch. The side keepers share a fixed inlet but have
// independent contacts, so simultaneous transfers can use both at once.
// The plugged sides sit high in their forks. On the way out of the inlet,
// each signal drives a ferrule along the guide into the sprung receiver.
function router(m, phase, route) {
	const enamel = 0x8a4844,
		gasket = 0x523336;
	shoe(m, enamel, phase);
	// Winding drum and cable guides tucked behind the moving arms.
	m.post(-8, -8, 16, 12, 4, iron);
	m.post(-8, -8, 20, 10.5, 7, pine);
	m.post(-8, -8, 27, 11, 1.6, steel);
	m.post(-8, -8, 28.6, 9, 1.2, ink);
	m.post(-8, -8, 29.8, 5, 1.4, sage);
	for (const side of ['a', 'b']) {
		const engaged = route === side || route === 'both';
		const hot = phase > 0 && engaged;
		const point = (u, v, h) => (side === 'a' ? [u, v, h] : [v, u, h]);
		const post = (u, v, h, r, d, tint) => m.post(...point(u, v, h), r, d, tint);
		const shaft = (u, v, h, r, d, tint) => m.shaft(...point(u, v, h), r, d, tint, side === 'b');
		// Vertical guides seat the upper receiver as the clutch engages.
		const lift = engaged ? [0, 0.5, 1, 3, 4, 2][phase] : -8;
		const height = 51 + lift;
		post(-16, 4, 16, 6.6, 6, slate);
		post(-16, 4, 22, 5.5, 15, gasket);
		post(-16, 4, 35, 6, 2, steel);
		post(-16, 4, 37, 3.2, height - 37, nickel);
		// A separate front stanchion keeps the unselected, lowered port
		// legible against the dark well when its arm is folded away.
		post(-16, 15, 16, 6.6, 4, steel);
		post(-16, 15, 20, 5.4, 10, iron);
		post(-16, 15, 30, 3.4, height - 30, steel);
		post(-16, 15, 29, 5.9, 1.5, nickel);
		// Flexible line carries the signal away from the high selector.
		m.tube(
			[
				point(-17, 13, height),
				point(-21, 9, height + 1),
				point(-22, -3, height - 4),
				point(-20, -9, 29),
				point(-17, -9, 24),
			],
			1.75,
			slate,
		);
		shaft(-16, 10, height, 5, 13, steel);
		// Metal receiver and its launch lamp. One ring on A, two on B.
		post(-16, 15, height - 6, 7.2, 3, ink);
		post(-16, 15, height - 3, 7.9, 7, engaged ? enamel : slate);
		post(-16, 15, height + 3, 8.4, 2, engaged ? nickel : steel);
		if (side === 'b') post(-16, 15, height - 1, 8.3, 1.5, engaged ? nickel : steel);
		post(-16, 15, height + 5, 7.1, 1.5, ink);
		const lit = hot && phase >= 3;
		m.drum(
			...point(-16, 15, height + 6.5),
			5.8,
			lit ? 2.3 : 1,
			lit ? lamp(0xadfaff) : finish(engaged ? green : iron),
		);
		// Telescoping optical coupler. Its nose drops into a low detent when
		// disconnected. Both sides pivot on the same front bearing.
		const start = point(14, 14, 23);
		const end = engaged ? point(-16, 14, height) : point(-11, 14, 26);
		const along = (p) => start.map((v, i) => v + (end[i] - v) * p);
		m.strut(start, end, 4.7, engaged ? nickel : slate);
		if (!engaged) m.strut(along(0.56), along(0.63), 5.1, steel);
		m.strut(along(0.07), along(0.35), 6.2, engaged ? enamel : slate);
		m.strut(along(0.29), along(0.36), 6.6, steel);
		m.strut(along(0.8), end, 5.6, engaged ? steel : iron);
		if (engaged) {
			const stop = [0.36, 0.39, 0.5, 0.66, 0.72, 0.57][phase];
			m.strut(along(stop), along(stop + 0.16), 6.3, sage);
			if (hot) m.strut(along(stop + 0.02), along(stop + 0.15), 6.9, nickel, 16, 5).material = lamp(0x8cecd2);
		}
	}
	for (const [h, r, depth, c] of [
		[16, 11, 4, iron],
		[20, 10, 7, enamel],
		[27, 10.5, 1.5, nickel],
		[28.5, 9, 1.2, gasket],
		[29.7, 7, 1.2, ink],
	])
		m.post(14, 14, h, r, depth, c);
	for (const t of [-1, 0, 1]) {
		m.block(21 + t * 3, 21 - t * 3, 22, 2, 1.6, 4, steel).rotation.y = Math.PI / 4;
	}
	m.drum(14, 14, 31, 5, 1.5, phase > 0 && phase <= 2 ? lamp(0xadfaff) : finish(steel));
}

// Each bay has one inward-facing lead socket. The two views share geometry,
// but the light and shadow differ on the X and Z faces.
function inlet(m, side) {
	for (const [offset, r, c] of [
		[-4, 5.3, iron],
		[-2, 5.5, steel],
		[0, 4.8, nickel],
		[1, 3, ink],
	]) {
		m.shaft(side ? 0 : offset, side ? offset : 0, 0, r, 2, c, !side);
	}
}

// A tripped dispatch jack closes its neck with a transverse stop.
// The pale inlay still reads across the red edge in low contrast.
function interlock(m, side) {
	inlet(m, side);
	const bar = (u, h, w, depth, height, material) =>
		m.box(side ? 0 : u, side ? u : 0, h, side ? w : depth, side ? depth : w, height, material);
	bar(2.9, -4.8, 15, 2.9, 10, finish(iron));
	bar(4.5, -3.9, 14, 1.6, 8.9, finish(carmine));
	bar(4.5, 4.8, 14, 1.8, 1.9, lamp(0xff6757));
	bar(5.5, -0.7, 9, 0.8, 2.3, lamp(0xffefd3));
}

// The service disconnect clamps the power hub while the host is offline.
function lock(m) {
	m.hex(0, 0, -2, 13, 3, ink).rotation.y = Math.PI / 4;
	m.hex(0, 0, 1, 12, 1.4, carmine).rotation.y = Math.PI / 4;
	m.block(0, 0, 2.4, 16, 5, 1.3, chalk).rotation.y = Math.PI / 4;
	for (const sign of [-1, 1]) {
		m.post(sign * 7, sign * -7, -1, 2.1, 3, steel);
		m.post(sign * 7, sign * -7, 2, 1.2, 1.5, nickel);
	}
}

const builders = {
	spindle,
	equalizer,
	router,
	lock,
	inlet,
	interlock,
	plinth: (m) => foundation(m, false, true),
	base: (m) => foundation(m, false),
	three: (m) => foundation(m, true),
	paired: (m) => foundation(m, true, false, true),
	return: reply,
	printer,
	assemble,
	clone,
	echo,
	filter,
	store,
};
export function platformFrame(row, phase, width, height, ox, oy, size, route, reverse = false) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			builders[row](m, phase, route);
			// Bake smaller, separately lit stock models at their native density.
			for (let n = start; n < scene.children.length; ++n) {
				if (row === 'paired' || row === 'clone' || row === 'spindle' || row === 'interlock' || row === 'equalizer')
					scene.children[n].renderOrder = reverse ? scene.children.length - n : n;
				if (size === 1) continue;
				scene.children[n].position.multiplyScalar(size);
				scene.children[n].scale.multiplyScalar(size);
			}
		},
		width,
		height,
		ox,
		oy,
		6,
	).data;
}
