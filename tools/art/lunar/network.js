// Working profiles for the network equipment. Only the selected machine is
// built. Tiers, the shared foundation and the optical jacks sit below it.
import * as T from 'three';
import { dark, iron, pewter, nickel, mint, panel, tau, lamp } from './mechanics.js';
import { air, paper, deep, glaze, copper, corners, polygon, hatch, gearbox, vent, networkDrive } from './network-works.js';
import { terminal, chat } from './network-telegraph.js';
import { otel, dish } from './network-optics.js';

// NGINX. A rocking equalizer shares one intake between two pistons. The
// diagonal web and its white guides form an N in the hexagonal valve chest.
function nginx(m, d) {
	const { block, post, profile, strut, smallScrew, shaft, tube } = m;
	const jade = 0x3a9669, pine = 0x235846;
	m.skid(pine);
	gearbox(m, d, pine, 31);
	const hex = (r) => polygon(corners(6, r));
	profile(hex(27), 0, -8, 50, 28, jade);
	profile(hex(27.35), 0, -5, 50, 1, pine);
	profile(hex(27.35), 0, 15, 50, 1, pine);
	profile(hex(26), 0, 20, 50, 1.8, nickel);
	const face = 22 + d.gap;
	profile(hex(25.2), 0, face, 50, 2, jade);
	for (const [x, y] of corners(6, 21.7)) smallScrew(x, face + 2.2, 50 + y);
	const a = 0.33 * d.sweep;
	for (const sign of [-1, 1]) {
		const x = sign * 23;
		const height = 76 + x * Math.sin(a);
		// Split iron collars retain the plunger at either end of the stroke.
		post(x, -16, 31, 7.4, 25, jade);
		for (const y of [31, 53, 56]) post(x, -16, y, 7.65, 1.6, y === 53 ? nickel : pine);
		post(x, -16, 57.6, 5, 2, dark);
		post(x, -16, 58, 3.5, height - 58, nickel);
		shaft(x, -16, height, 3.4, 11, pine);
		m.boss(x, -10.5, height, 3);
		for (const z of [-17, -13])
			tube([[x, z, 37], [x * 1.27, z, 37], [x * 1.31, z + 4, 34], [x * 1.31, z + 16, 30],
				[x * 1.18, z + 18, 28]], 1.1, nickel);
		profile(panel(0, 0, 5.6, 26, 2.6), sign * 10, face + 1.9, 50, 2, paper);
		m.box(x, 16, 31, 7, 4, 1, d.active && sign * d.sweep > 0.45 ? lamp(mint) : iron);
	}
	// Relief visible edge-on over the slot between the two guide bars.
	profile(polygon([[-10, 13], [-7, 13], [10, -9], [10, -13], [7, -13], [-10, 9]]), 0, face + 2, 50, 1.9, paper);
	m.casting(-3.5, -22, 30, 7, 48, 12, 3, iron);
	strut([-23, -16, 76 - 23 * Math.sin(a)], [23, -16, 76 + 23 * Math.sin(a)], 2.8, jade);
	shaft(0, -17, 76, 4.2, 14, pewter);
	return vent(m, 12, -20, 31, 22, pine);
}

// FRRouting. A four-way railway switch. The vane and counterweight move
// together over a circle of indexed delivery ports.
function frr(m, d) {
	const { post, ring, block, tube } = m;
	const sea = 0x457da6, bright = 0x8dc1d6;
	m.skid(deep);
	post(0, 0, 12, 29, 26, deep);
	// At high load the cap separates from the drive drum.
	for (let i = 0; i < 20; i++) {
		const angle = (i * tau) / 20;
		block(29 * Math.sin(angle), 29 * Math.cos(angle), 15, 4.2, 1, 20, sea).rotation.y = angle;
	}
	ring(0, 0, 16, 29, 1.4, pewter);
	post(0, 0, 36, 28.5, 10, dark);
	const cap = 37 + d.gap;
	post(0, 0, cap, 31.5, 6, sea);
	ring(0, 0, cap, 31.5, 1.2, nickel);
	post(0, 0, cap + 6, 30.6, 1, deep);
	post(0, 0, cap + 7, 26, 0.5, iron);
	for (let i = 0; i < 32; i++) {
		const a = (i * tau) / 32;
		block(27 * Math.sin(a), 27 * Math.cos(a), cap + 7, i % 2 ? 0.6 : 1.4, i % 2 ? 2.4 : 4, 0.65,
			i % 8 === 0 ? paper : nickel).rotation.y = a;
	}
	const angle = Math.PI / 4 + d.sweep * 0.9;
	for (let i = 0; i < 4; i++) {
		const a = i * Math.PI / 2, x = Math.sin(a), z = Math.cos(a);
		m.shaft(28 * x, 28 * z, 25, 8.8, 6.7, iron, !!x);
		for (const [j, r, c] of [[31, 8.3, bright], [32, 6.9, deep], [33, 5.2, dark]])
			m.shaft(j * x, j * z, 25, r, 1.4, c, !!x);
		const lit = d.active && Math.cos(a - angle) > 0.9;
		m.box(x * 33.9, z * 33.9, 23, x ? 0.8 : 7, x ? 7 : 0.8, 4, lit ? lamp(air) : pewter);
		tube([[x * 9, z * 9, cap + 8], [x * 16, z * 16, cap + 8], [x * 23, z * 23, cap + 8]], 1.5,
			lit ? bright : pewter);
	}
	const arm = polygon([[-3, -17], [-3, 11], [-8, 11], [0, 28], [8, 11], [3, 11], [3, -17]]);
	const vane = m.profile(arm, 0, 0, cap + 15, 3, paper);
	vane.rotation.set(Math.PI / 2, angle, 0, 'YXZ');
	post(-16 * Math.sin(angle), -16 * Math.cos(angle), cap + 11, 6, 5, copper);
	post(0, 0, cap + 7, 7.6, 5, nickel);
	post(0, 0, cap + 15, 6, 5, sea);
	post(0, 0, cap + 20, 3.9, 4, dark);
	ring(0, 0, cap + 23.6, 3.8, 0.7, nickel);
	return [0, 0, cap + 24];
}

// Cloudflare. An orange cloud bell rises to expose a file of cached copies.
// The white scan head slides along the slot in the bell's foot.
function cloudflare(m, d) {
	const orange = 0xed8f40, rust = 0x9b5337, sun = 0xffbc58;
	const { block, post, profile, tube, smallScrew } = m;
	m.skid(rust);
	gearbox(m, d, rust, 30, 56);
	const cap = 36 + d.lift * 13;
	const cloud = new T.Shape();
	cloud.moveTo(-30, 0);
	cloud.lineTo(-30, 7);
	cloud.bezierCurveTo(-30, 14, -27, 18, -20, 18);
	cloud.bezierCurveTo(-15, 38, 10, 36, 12, 18);
	cloud.bezierCurveTo(24, 23, 31, 14, 31, 6);
	cloud.lineTo(31, 0);
	cloud.closePath();
	for (const x of [-24, 24]) {
		post(x, 2, 30, 5, 4, iron);
		post(x, 2, 34, 3, cap + 3 - 34, nickel);
		m.spring(x, 2, 34, 3.8, cap + 1 - 34, 4, 0.6, copper);
	}
	block(0, -6, 30, 36, 26, 21, dark);
	for (let i = 0; i < 4; i++) {
		const h = 31 + 4.5 * i;
		block(0, 6, h, 32, 24, 2.6, paper);
		block(0, 14, h + 2, 34, 9, 1.6, i % 2 ? pewter : nickel);
	}
	profile(cloud, 0, -20, cap, 38, orange);
	for (const z of [-15, 12]) profile(cloud, 0, z, cap + 0.5, 1.5, sun);
	profile(cloud, 0, 18, cap, 1, rust);
	profile(cloud, 0, 19 + d.gap, cap, 2, orange);
	const tail = new T.Shape();
	tail.moveTo(9, 0);
	tail.lineTo(16, 18);
	tail.bezierCurveTo(25, 20, 31, 14, 31, 6);
	tail.lineTo(31, 0);
	tail.closePath();
	profile(tail, 0, 21 + d.gap, cap, 0.9, sun);
	for (const x of [-24, 24]) smallScrew(x, 21.2 + d.gap, cap + 8);
	profile(panel(0, 0, 59, 6, 2), 0, 21 + d.gap, cap + 2.5, 1.3, rust);
	block(0, 22.4 + d.gap, cap + 2, 53, 0.5, 1.7, paper);
	const read = d.sweep * 19;
	profile(panel(0, 0, 13, 6.5, 2), read, 22 + d.gap, cap + 2.6, 2.4, sun);
	m.box(read, 24.4 + d.gap, cap + 1.7, 8, 0.35, 2, d.active ? lamp(air) : paper);
	tube([[27, -12, 31], [31, -12, 35], [34, -4, cap + 2], [34, 6, cap + 7], [29, 6, cap + 7]], 1.1, pewter);
	return vent(m, 21, -8, cap + 15, 6, rust);
}

// nftables. A geared, counterweighted cast-iron portcullis slides up into
// a brick-lined lintel and retracts flush with the sill after inspection.
function firewall(m, d) {
	const red = 0xb44f42, oxide = 0x803b35, edge = 0xd47e56;
	const { block, casting, post, shaft, profile, smallScrew } = m;
	m.skid(oxide);
	const lift = 19 * d.lift;
	for (const sign of [-1, 1]) {
		const x = 23 * sign;
		casting(x - 9, -23, 12, 18, 47, 42, 3, oxide);
		block(sign * 14, 10, 12, 3, 7, 44, iron);
		for (let i = 0; i < 4; i++) {
			casting(x - 8, 18, 13 + i * 10, 16, 9.3, 4, 1.25, i % 2 ? red : edge);
			smallScrew(x + 4 * sign, 22.2, 18 + i * 10);
		}
		// Lift chains are wound on the upper shaft, inside a drum at each end.
		post(sign * 15, 13, 12, 1.27, 47, nickel);
		post(x, -9, 55, 4, 11, iron);
		if (sign > 0) hatch(m, d, 32.1, -6, 28, 21, 19, red, true);
	}
	casting(-32, -20, 42, 64, 18, 29, 3, red);
	casting(-32, 17, 42, 64, 18, 7, 3, red);
	for (const x of [-28, -15, 15, 28]) smallScrew(x, 24.3, 54);
	shaft(0, 13, 56, 3, 64, pewter, true);
	m.wheel(28.6, 13, 56, 10, 16, copper, lift / 9 + d.shake * 0.22, true);
	block(0, 13, 12, 25, 30, 1.7, dark);
	for (let x = -10; x <= 10; x += 5) {
		block(x, 13, 14 + lift, 2.5, 4, 30, pewter);
		block(x, 15, 14 + lift, 0.78, 0.5, 30, nickel);
	}
	block(0, 13, 13 + lift, 29, 6, 3.5, iron);
	m.box(0, 16, 14 + lift, 21, 0.45, 1.2, d.active ? lamp(mint) : nickel);
	// A shield is part of the casting, with a keyway cut down to its core.
	const shield = polygon([[-10, 8], [0, 10], [10, 8], [10, -1], [7, -7], [0, -12], [-7, -7], [-10, -1]]);
	shield.holes.push(panel(0, 0, 4.7, 11, 2.3));
	profile(shield, 0, 24, 50, 2, paper);
	shaft(0, 25, 53, 3.25, 3, oxide);
	return vent(m, -22, -11, 60, 11, red);
}

// PgBouncer. Three permanently seated connection valves share one steam
// header. The selector shoe draws a valve out and returns it to the seat.
function pooler(m, d) {
	const { post, ring, block, tube } = m;
	m.skid(deep);
	gearbox(m, d, glaze, 31);
	const position = [0, 1, 2, 2, 2, 1];
	const x = (position[d.frame] - 1) * 18;
	const travel = d.active ? x : 0;
	block(0, -13, 31, 52, 15, 18, deep);
	for (const i of [-1, 0, 1]) {
		const u = i * 18;
		const chosen = u === travel;
		const h = 60 + (chosen ? d.lift * 13 : 0);
		post(u, 6, 31, 8.1, 6, iron);
		post(u, 6, 37, 7.35, 17, glaze);
		for (const y of [36, 52]) ring(u, 6, y, 7.4, 1, nickel);
		post(u, 6, 54, 7, 2, dark);
		post(u, 6, 56, 4, h - 56, nickel);
		post(u, 6, h, 6.85, 3.8, deep);
		m.drum(u, 6, h + 3.8, 5.2, 1.25, d.active && chosen ? lamp(air) : paper);
		ring(u, 6, h + 4.6, 5.3, 0.58, pewter);
		// Copper return pipes join each cylinder to the common header.
		tube([[u, 12, 46], [u, 18, 46], [u, 21, 43], [u, 21, 36]], 1.65, copper);
		m.shaft(u, 21, 36, 4.2, 5, nickel, true);
	}
	m.shaft(0, 21, 36, 3.2, 48, deep, true);
	for (const sign of [-1, 1]) {
		post(sign * 24, -12, 48, 3.1, 16, nickel);
		m.shaft(sign * 24, -12, 64, 4.6, 8, deep);
	}
	m.shaft(0, -12, 64, 2.2, 48, nickel, true);
	m.casting(travel - 6, -17, 57, 12, 14, 11, 2, glaze);
	block(travel, -4, 60 + d.lift * 13, 8, 11, 3, paper);
	post(travel, -9, 67, 2.6, Math.max(1, d.lift * 13 - 4), iron);
	return vent(m, 0, -17, 49, 9, copper);
}

// A seven-sided marine engine. Each turn of the white helm presses the
// corresponding valve in the lower arc of the distribution ring.
function kubernetes(m, d) {
	const { profile, shaft, strut, ring, post } = m;
	const cobalt = 0x416fbd;
	m.skid(deep);
	gearbox(m, d, cobalt, 31);
	const center = 54;
	const plate = (r) => polygon(corners(7, r));
	profile(plate(29), 0, -20, center, 32, cobalt);
	profile(plate(28.1), 0, 12, center, 1.9, deep);
	const rim = plate(28);
	rim.holes.push(polygon(corners(7, 21)));
	profile(rim, 0, 14 + d.gap, center, 3, cobalt);
	for (const [x, h] of corners(7, 24)) m.smallScrew(x, 17.2 + d.gap, center + h);
	for (const z of [-17, 7]) profile(plate(29.4), 0, z, center, 1.05, deep);
	shaft(0, 16, center, 4.6, 16, iron);
	const helm = d.lift * 0.68 + d.shake * 0.19;
	ring(0, 20, center, 15, 1.87, paper, 'z');
	for (const [x, h] of corners(7, 1, Math.PI / 2 + helm)) {
		strut([2 * x, 20, center + 2 * h], [19.7 * x, 20, center + 19.7 * h], 1.47, paper);
		shaft(19.5 * x, 20, center + 19.5 * h, 1.67, 3.1, paper);
	}
	shaft(0, 21, center, 6.1, 4, paper);
	shaft(0, 23.4, center, 3.3, 0.9, deep);
	for (let i = 0; i < 3; i++) {
		const z = -12 + i * 10, selected = d.active && d.slot === i;
		const up = selected ? 30 : 39;
		m.shaft(27, z, 32, 4, 8, iron, true);
		post(29, z, 31, 4.6, 5, deep);
		post(29, z, 36, 2.8, up - 26, nickel);
		post(29, z, up + 10, 3.7, 2.7, cobalt);
		m.drum(29, z, up + 12.7, 2.7, 0.6, selected ? lamp(mint) : paper);
	}
	return vent(m, 25, -21, 30, 15, deep);
}

// Envoy. Two sliding castings form the diagonal strokes of the proxy.
// A relay in their central opening carries the impulse to the second side.
function envoy(m, d) {
	const { profile, shaft, casting, post, block, tube } = m;
	const plum = 0x754975, mauve = 0xb15b91, rose = 0xd087a0;
	m.skid(plum);
	gearbox(m, d, plum, 31, 58);
	casting(-27, -23, 30, 54, 33, 14, 5, mauve);
	const pass = d.lift * 7;
	const chevron = polygon([[-16, -24], [-24, -17], [-10, 0], [-24, 17], [-16, 24],
		[2, 4], [2, -4]]);
	for (const sign of [-1, 1]) {
		const z = sign * 9 + 6;
		const x = sign * (6 + pass);
		shaft(0, z, 32, 1.6, 57, nickel, true);
		block(x - sign * 14, z, 31, 12, 13, 6, iron);
		// The opposite cheek faces inward across the axial transfer bore.
		for (const [offset, depth, color] of [[-5, 10, plum], [5 + d.gap, 2, sign > 0 ? mauve : rose]]) {
			const plate = profile(chevron, x, z + offset, 55, depth, color);
			if (sign < 0) plate.rotateZ(Math.PI);
		}
		for (const h of [38, 72]) m.smallScrew(x - sign * 16, z + 7.2 + d.gap, h);
		tube([[sign * 19, -19, 60], [sign * 25, -19, 65], [sign * 28, -12, 55], [sign * 28, -9, 35]],
			1.4, nickel);
	}
	shaft(0, 3, 55, 5.5, 25, iron);
	shaft(0, 13 + pass, 55, 3.7, 16, nickel);
	shaft(0, 22 + pass, 55, 4.9, 2, plum);
	m.box(0, 23.25 + pass, 52.5, 5, 0.8, 5, d.active ? lamp(air) : paper);
	for (const x of [-24, 24]) post(x, -19, 62, 2.7, 2, pewter);
	return vent(m, 0, -17, 63, 4.3, plum);
}

const trades = { nginx, frr, cloudflare, nftables: firewall, pgbouncer: pooler,
	envoy, otel, 'kube-service': kubernetes, dish, terminal, chat };
export function network(m, art, motion) {
	const drive = networkDrive(motion);
	return trades[art](m, drive);
}
