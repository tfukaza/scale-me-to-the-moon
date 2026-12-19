// NGINX twin slide valve. The half-tile carriers have separate beds,
// shutters and counterweights. Keep every pose on the same two rails.
import { conveyor } from './conveyor.js';
import { projectPoint } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, lamp, mint } from './mechanics.js';
import { corners, polygon, paper } from './network-works.js';

const jade = 0x36875f, pine = 0x204e41, black = 0x111f2b;
const brass = 0xbd8a62;
const pitch = 24 * Math.SQRT2;
const lanes = [
	{ z: -pitch / 4, bed: 32.6, slideRise: 4.2 },
	{ z: 3 * pitch / 4, bed: 26.6, slideRise: 0 },
];
export const track = lanes.map(({ z, bed }) =>
	Array.from({ length: 49 }, (_, i) => projectPoint((i - 24) * Math.SQRT2, z, bed)));

function casework(m, stacked = false) {
	if (stacked) {
		// The workshop's service drawers end at the six-unit collar.
		m.plate(69, 6, black, 2);
		m.plate(86, 8, pewter, 1.5);
		m.plate(87, 9.5, iron, 7);
	} else {
		m.plate(91, 0, black, 3.5);
		m.plate(90, 3.5, pewter, 2);
		m.plate(87, 5.5, iron, 11);
	}
	m.plate(88, 16.5, pine, 2.5);
	m.plate(86, 19, nickel, 1);
	m.plate(82, 20, dark, 2);
	m.block(0, -32, 22, 78, 21, 16, pine);
	m.block(0, -32, 38, 79, 22, 2, nickel);
	for (const side of [-1, 1]) {
		const x = side * 31;
		m.post(x, -32, 40, 6.6, 17, jade);
		m.post(x, -32, 57, 6.9, 2, nickel);
		m.post(x, -32, 59, 4.8, 4, paper);
		m.post(x, -32, 63, 5.4, 1.6, dark);
		for (const y of [43, 53]) m.ring(x, -32, y, 6.5, 1, nickel);
		m.tube([[x, -26, 51], [x + 5 * side, -24, 51], [x + 5 * side, -22, 34],
			[x, -19, 31]], 1.6, brass);
		m.block(side * 43.7, 0, 7, 1, 52, 8, dark);
		m.block(0, side * 43.7, 7, 52, 1, 8, dark);
		for (let u = -21; u <= 21; u += 6) {
			m.block(side * 44.4, u, 8, 0.9, 3, 6, pewter);
			m.block(u, side * 44.4, 8, 3, 0.9, 6, pewter);
		}
	}
	// Layered enamel valve chest and recessed ivory N.
	for (const [r,z,d,color] of [[27,-41,13,iron],[27.5,-28,2,pine],[26,-26,2,nickel],[24.8,-24,2,jade]])
		m.profile(polygon(corners(6, r)), 0, z, 62, d, color);
	for (const x of [-10, 10]) m.block(x, -21, 49, 5, 3, 26, paper);
	m.profile(polygon([[-11,13],[-7,13],[11,-9],[11,-13],[7,-13],[-11,9]]), 0, -19.3, 62, 1.5, paper);
	for (const [x, y] of corners(6, 21)) m.shaft(x, -21.5, 62 + y, 1.25, 1.6, brass);
}

function bedplate(m, lane) {
	const { z, bed } = lanes[lane];
	m.block(0, z, 21, 87, 29, bed - 24, pine);
	m.block(0, z, bed - 3, 86, 28, 2.5, black);
	for (const s of [-1, 1]) {
		m.block(0, z + s * 10, bed - 1.1, 86, 2.6, 1.5, iron);
		m.block(0, z + s * 10, bed + 0.4, 86, 2.4, 1, nickel);
		// Recess the well between the runners and bolt down its sill.
		m.block(s * pitch, z, bed - 3, 18, 19, 2, dark);
		for (const u of [-8.5, 8.5])
			m.block(s * pitch + u, z, bed - 1, 1.5, 19, 1.4, nickel);
		for (const d of [-1, 1])
			m.post(s * (pitch + d * 6), z - 10, bed + 1.4, 1.15, 0.9, iron);
	}
}

// Two steel doors retract into opposite runners. Each well uses its own
// baked pose, so the opposite end and the other belt can stay closed.
function shutter(m, lane, end, opening) {
	const { z, bed } = lanes[lane];
	const x = (end ? 1 : -1) * pitch;
	for (const side of [-1, 1]) {
		const inset = z + side * (4.5 + 3.8 * opening);
		const width = 8.8 - 6.9 * opening;
		m.block(x, inset, bed - 1, 15.8, width, 1.2, iron);
		m.block(x, inset, bed + 0.2, 14.5, width - 0.3, 0.6, pewter);
		m.block(x, inset - side * (width / 2 - 0.4), bed + 0.8,
			13.8, 0.8, 0.5, opening ? brass : nickel);
	}
}
function tread(m, lane, pose) {
	const { z, bed } = lanes[lane];
	conveyor(m, -pitch * 0.75, pitch * 0.75, z, bed, false,
		pose === 0 ? 0 : pose > 4 ? -1 : 1, (pose - 1) % 4, 'through');
}

function latch(m, lane, lift) {
	const { z, bed } = lanes[lane];
	const tip = z + 6 - 18 * lift;
	m.block(0, z - 12, bed + 1, 9, 6, 7, pine);
	m.block(0, z - 12, bed + 8, 9.5, 6.5, 1, nickel);
	m.block(0, (tip + z - 12) / 2, bed + 9.05, 4.5, tip - z + 14.8, 2, pewter);
	m.block(0, tip, bed + 0.4, 4, 4, 11, iron);
	m.block(0, tip, bed + 11.4, 6, 6, 1.8, lift > 0.3 ? nickel : brass);
	m.box(0, tip, bed + 13.25, 3, 3, 0.9, lamp(lift > 0.3 ? mint : 0xff9c73));
	m.block(0, tip + 2.12, bed + 1.5, 2, 1, 7.3, nickel);
}

function piston(m, lane, lift) {
	const x = lane ? 31 : -31;
	const rise = 3 + 10 * lift;
	m.post(x, -32, 64.6, 3, rise, nickel);
	m.post(x, -32, 64.6 + rise, 5, 3, 0xb74732);
	m.post(x, -32, 67.6 + rise, 4, 1.4, paper);
}

function front(m, lane, state) {
	const { z, bed, slideRise } = lanes[lane];
	m.block(0, z + 13, bed - 5, 85, 5, 6.8, iron);
	m.block(0, z + 13, bed + 1.8, 85, 4, 1.1, nickel);
	m.block(0, z + 16, bed - 4, 73, 2, 5, pine);
	for (const side of [-1, 1]) {
		const x = pitch * side;
		m.block(x, z + 13, bed - 3, 10, 6, 7, jade);
		m.shaft(x, z + 16, bed + 0.6, 1.6, 1.8, nickel);
		const lit = state === (side > 0 ? 2 : 3);
		m.box(x, z + 12, bed + 4, 4.6, 2.6, 1.2,
			lit ? lamp(0xb7cfcc) : state === 1 && side < 0 ? lamp(0xff8971) : dark);
	}
	// A nickel route slide travels between two stops on the same plane
	// as the belt.
	const mount = bed + slideRise;
	m.block(0, z + 17.45, mount - 2.15, 29, 1.75, 6.15, pewter);
	m.block(0, z + 18.58, mount - 1.65, 27.4, 0.65, 5.15, 0x0e1620);
	for (const side of [-1, 1]) {
		if (slideRise) m.block(12.5 * side, z + 16.7, bed - 2.4, 2.25, 2.4, slideRise + 1, iron);
		m.block(12.5 * side, z + 19, mount - 1.35, 0.8, 0.65, 4.45, nickel);
	}
}

function routeSlide(m, lane, pose) {
	const { z, bed, slideRise } = lanes[lane];
	const mount = bed + slideRise;
	if (pose >= 2) {
		const d = pose < 6 ? 1 : -1;
		const reach = 0.6 + 1.8 * ((pose - 2) % 4);
		const pointer = [[-5, -0.96], [-0.85, -0.96], [-0.85, -2.55], [5.2, 0],
			[-0.85, 2.55], [-0.85, 0.96], [-5, 0.96]].map(([u, v]) => [d * u, v]);
		m.profile(polygon(pointer), d * reach, z + 19.1, mount + 0.94, 0.9, 0xe0e2d7);
	} else {
		// The refusal pawl rises out of the center while the valve is shut.
		m.block(0, z + 19.55, mount - 0.25, pose ? 5 : 4, 1.05, pose ? 4.6 : 1.5, pose ? brass : iron);
		if (pose) m.block(0, z + 20.15, mount + 4.37, 5.5, 1.2, 0.9, nickel);
	}
}

// The workshop exposes aggregate pressure, without individual routings.
// Only cycle the inlet. Keep the second bed parked and the stop shut
// under overload. Both floors use the same head and moving hardware.
export function deskGate(m, drive) {
	casework(m, true);
	const pressure = drive.active ? Math.min(1, Math.max(0, drive.lift)) : 0;
	for (let lane = 0; lane < lanes.length; lane++) {
		const active = drive.active && lane === 0;
		piston(m, lane, active ? pressure : 0);
		bedplate(m, lane);
		tread(m, lane, active && !drive.gap ? 1 + drive.frame % 4 : 0);
		shutter(m, lane, 0, active ? pressure : 0);
		shutter(m, lane, 1, 0);
		latch(m, lane, active && !drive.gap ? pressure : 0);
		front(m, lane, active ? drive.gap ? 1 : 2 : 0);
		routeSlide(m, lane, active ? drive.gap ? 1 : 2 + Math.round(3 * pressure) : 0);
	}
	return [-31, -32, 69 + 10 * pressure];
}

export function gateFrame(layer, lane, pose, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (layer === 'case') casework(m);
		else if (layer === 'bed') bedplate(m, lane);
		else if (layer === 'belt') tread(m, lane, pose);
		else if (layer === 'shutter') shutter(m, Math.floor(lane / 2), lane % 2, pose / 6);
		else if (layer === 'front') front(m, lane, pose);
		else if (layer === 'slide') routeSlide(m, lane, pose);
		else if (layer === 'piston') piston(m, lane, pose / 8);
		else latch(m, lane, pose / 8);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
