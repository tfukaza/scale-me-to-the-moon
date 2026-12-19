// Two-tile service bench sized to the same skid as the removable host
// appliance. The exposed sides carry four film gates and a receiving bin.
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { finish } from './clockwork.js';
import { iron, nickel, pewter, lamp } from './mechanics.js';
import { atAxis, rollerSteel } from './pallet-cutaway.js';

const graphite = 0x16212a, steel = 0x485764;
const half = 12 * Math.SQRT2, bed = 27.1;
const pitch = Math.sqrt(1 - (14 / 24) ** 2);
// Clear the full three-reel pallet without moving the roller contact,
// fiber sockets or film gates. The removable head seats 12 pixels higher.
const headRise = 12 / pitch;

// The two wells sit on opposite half-tile centres. Turn the load at the
// front stop, under the optical head. The left rollers follow +X, the
// right ones -Z. Both rise through the same casing as the job cassettes.
function chamber(m, rise) {
	m.block(-12, -12, 24.6, 39, 39, 34.6 + rise, graphite);
	for (const reverse of [false, true]) {
		const { box, shaft } = atAxis(m, reverse);
		box(-half, half, 24.6, 23.5, 23.5, 0.56, pewter);
		box(-half, half, 25.16, 21, 21, 0.35, graphite);
		if (rise) {
			for (const d of [-9.8, 9.8])
				box(-half + d, half, 25.5, 1.2, 19, 1.6, steel);
			continue;
		}
		for (let k = -1; k <= 1; k++) shaft(k * 4.75, half, bed - 1.45, 1.45, 19, rollerSteel(k));
		box(0, half - 10.3, 24.6, 12.2, 1.55, 4, nickel);
		for (const s of [-1, 1]) {
			box(-half + s * 9, half, 25.6, 1.4, 19, 1.5, steel);
			shaft(-half + s * 6.7, half, 26.1, 0.98, 15.5, pewter);
		}
		box(-half, half, 25.6, 10.8, 14, 1, iron);
		box(-half, half, 26.6, 5, 11, 0.6, nickel);
	}
	m.post(half, half, 24.6, 12, 1.4, graphite);
	m.post(half, half, 26, 10, 0.3, nickel);
	m.post(half, half, 26.3, 8, 0.1, iron);
	for (const k of [-1, 0, 1]) m.shaft(half + 4 * k, half, 26.1, 1, 11, rollerSteel(k));
}

function filmLift(m, right) {
	const { box, shaft } = atAxis(m, right);
	box(-half, half, bed - 3.8, 18.6, 18.6, 2.35, steel);
	for (const k of [-1, 0, 1])
		shaft(k * 4.75, half, bed - 1.45, 1.45, 18.1, rollerSteel(k));
	for (const d of [-8.7, 8.7])
		box(-half + d, half, bed - 1.5, 1.2, 19.3, 1.9, pewter);
}

export function filmLiftContacts() {
	return [projectPoint(-half, half, bed), projectPoint(half, -half, bed)];
}

// Cover the nose of the open chamber last. The side columns, upper
// header and low retaining rail hide the actual edges of the carton.
function rim(m, rise) {
	for (const reverse of [false, true]) {
		const { box, shaft } = atAxis(m, reverse);
		box(-30, 30, 24.6, 5.2, 5.2, 34.6 + rise, steel);
		box(-30, 32.8, 27, 2.2, 0.8, 29 + rise, pewter);
		box(-30, 30, 25, 6.6, 6.6, 5, nickel);
		box(-30, 30, 53 + rise, 6.6, 6.6, 6, iron);
		if (rise) {
			box(-30, 30, 48, 6, 6, 4, nickel);
			box(-30, 33, 49, 4.5, 0.6, 1.5, graphite);
		}
		box(0.5, 30.5, 24.6, 53, 4, 2.7, iron);
		box(0.5, 30.5, 27.3, 53, 3, 0.8, nickel);
		box(-16, 32.55, 24.6, 17, 0.8, 2, pewter);
		for (const u of [6, 21]) shaft(u, 32.8, 25.8, 1.1, 0.9, pewter);
	}
	// The standard head bolts on at 51 projected pixels.
	m.plate(66, 59.2 + rise, finish(graphite), 1.6);
	m.plate(66.6, 60.8 + rise, finish(pewter), 1.2);
	m.plate(64, 62 + rise, finish(iron), 51 / pitch - 62);
}

function collar(m, step) {
	const height = 53 - step * 1.35;
	m.post(half, half, height, 8.5, 60 - height, pewter);
	m.post(half, half, height - 3, 11.5, 3, iron);
	m.drum(half, half, height - 4.6, 10.5, 1.6, step === 4 ? lamp(0xacf2df) : finish(nickel));
}
// The narrow optical pin lands on the hub so the spoke holes stay
// visible. Its longest stroke reaches the top of a single reel.
function reader(m, step) {
	const top = 60 + headRise;
	const head = 59 - step * 2;
	m.post(half, half, head + 6.2, 5, top - head - 6.2, pewter);
	m.post(half, half, head + 4.8, 6.5, 3.5, iron);
	m.post(half, half, head + 3.3, 5.5, 1.5, nickel);
	m.post(half, half, head, 2.2, 2, steel);
	m.drum(half, half, head + 1.8, 4.5, 1.5, step === 4 || step === 8 ? lamp(0x9fffd1) : finish(pewter));
}
// Two-tile instrument plinth. The operator terminal and collector bolt
// directly to the lid at the same datum as the task chamber.
function instrumentPlinth(m, recorder = false) {
	const width = 48 * Math.SQRT2;
	m.block(0, 0, 0, width, width, 2.4, graphite);
	for (const [w, y, h, tint] of [
		[67, 2.4, 1.8, pewter], [65, 4.2, 15.8, steel],
		[66.5, 20, 1.2, graphite], [67, 21.2, 1.6, nickel], [65, 22.8, 1.8, iron],
	]) m.plate(w, y, finish(tint), h);
	for (const pos of [-27, 27]) {
		m.block(pos, 32.5, 4.5, 4.2, 1.6, 15, pewter);
		for (const h of [6, 16]) m.block(pos, 33.4, h, 2, 0.8, 2, nickel);
		m.block(32.55, pos, 4.5, 1.8, 4, 15, iron);
	}
	if (recorder) return;
	// The side rails accept either the queue pickup lenses or film output.
	m.block(32.6, 0, 5, 0.8, 47, 14, graphite);
	for (let p = -21; p <= 21; p += 4.2) m.block(33.2, p, 6, 0.96, 2, 12, pewter);
}

// Chart drive inside the standard instrument base. A carriage runs on
// the near face of the paper. The shaft on the return wall indexes with
// the feed. The dark rest cover and the dropped stop flag are distinct.
function chartRecorder(m, step) {
	instrumentPlinth(m, true);
	const { block, box, shaft } = m;
	const closed = step === 10;
	const live = step >= 2 && !closed;
	const index = live ? step - 2 : 0;
	const phase = index * Math.PI / 4;
	const brass = 0xca9355;
	block(0, 32.45, 4.7, 48, 1.1, 15, graphite);
	block(0, 32.85, 6, 43, 0.8, 12, steel);
	if (step && !closed) {
		box(0, 33.16, 6.6, 41, 0.5, 10.8, lamp(0xe9d8af));
		for (let i = 0; i < 8; i++) {
			const mark = (i + index) % 8;
			const height = mark === 3 ? 7 : mark === 4 || mark === 2 ? 4.5 : 2;
			block(-17.5 + 5 * i, 33.5, 8, 3, 0.36, height, 0x2a4857);
		}
		const x = -16 * Math.cos(phase);
		block(x, 33.64, 5.6, 4, 0.45, 13, graphite);
		box(x, 33.84, 11, 3.5, 0.18, 7, live ? lamp(0xed6c34) : nickel);
	} else {
		for (const y of [7, 11, 15])
			block(0, 33.2, y, 41, 0.7, 2.9, closed ? 0x993b2c : iron);
		if (closed) box(0, 33.7, 9, 28, 0.4, 5, lamp(0xff7951));
	}
	block(32.6, 0, 5, 0.8, 48, 14, graphite);
	for (const z of [-17, -12, -7, -2]) block(33.15, z, 6, 0.9, 2, 12, pewter);
	shaft(33.2, 12, 12, 6.8, 0.6, brass, true);
	shaft(33.5, 12, 12, 5.4, 0.4, graphite, true);
	const lens = closed ? 0xff6241 : live ? 0x96ece6 : 0x445867;
	box(33.8, 12, 9.8, 0.22, 9.6, 4.4, lamp(lens)).rotation.x = phase;
}

// Spring timer on a cradle with a sloping dial, a milled winding crown
// and a trip flag below the glass. The shaft shares the case's tilt.
function chronometer(m, kind, step, count, scene) {
	const { block, box, shaft, post } = m;
	const body = kind === 'timer';
	const blue = 0x3e696b, rim = 0xb99156, ink = 0x13212a;
	if (body) {
		block(0, 0, 24.6, 57, 48, 4, graphite);
		block(0, 0, 28.6, 59, 50, 3, nickel);
		block(0, 0, 31.6, 55, 46, 8, blue);
		for (const x of [-21, 21]) {
			block(x, -3, 39.6, 8, 22, 19, steel);
			shaft(x, 9, 44, 2.8, 3, rim);
			for (const z of [16, -18]) post(x, z, 39.6, 2.3, 1.6, nickel);
		}
		block(0, 23, 32.4, 28, 2, 6, ink);
		for (let i = -2; i <= 2; i++) block(i * 5, 24.3, 33, 3, 1, 4.6, pewter);
	}
	const start = count();
	const h = 69;
	function spoke(angle, radius, z, width, length, color) {
		const part = block(radius * Math.sin(angle), z, h - length / 2 + radius * Math.cos(angle), width, 1, length, color);
		part.rotation.z = -angle;
	}
	if (body) {
		shaft(0, -7, h, 27, 18, blue);
		shaft(0, -16, h, 25, 3, pewter);
		shaft(0, 1, h, 29, 6, nickel);
		shaft(0, 5, h, 28, 4, rim);
		shaft(0, 7, h, 26, 2, ink);
		shaft(0, 8, h, 24.5, 1.8, 0xffedc4);
		for (let i = 0; i < 12; i++) {
			const major = i % 3 === 0;
			spoke(i * Math.PI / 6, major ? 20 : 21, 9.5, major ? 3.6 : 2.4, major ? 6 : 3.5, i ? ink : 0xb93d23);
		}
		post(0, -4, h + 26, 4, 5, steel);
		post(0, -4, h + 31, 7.4, 5, rim);
		post(0, -4, h + 36, 6.3, 1.4, nickel);
		shaft(0, 11, h, 3.6, 3, ink);
	} else {
		const angle = step ? (step - 1) * Math.PI / 18 : Math.PI;
		spoke(angle, step ? 6 : 4, 12, 3.6, step ? 24 : 13, ink);
		shaft(0, 13, h, 3.1, 2, step ? 0xc44728 : pewter);
	}
	// Lean the instrument back in the y/z plane, keeping the deck axes.
	const tilt = -0.41;
	for (let i = start; i < count(); i++) {
		const part = scene.children[i], { y, z } = part.position;
		part.position.y = h + (y - h) * Math.cos(tilt) - z * Math.sin(tilt);
		part.position.z = (y - h) * Math.sin(tilt) + z * Math.cos(tilt);
		part.rotateOnWorldAxis(part.position.clone().set(1, 0, 0), tilt);
	}
}

// The spring drives a punched order down between two rollers. Keep the
// chute and moving stock together so the near drum always covers the foot.
function orderReader(m, step) {
	const { block, shaft } = m;
	const brass = 0xbc8650, enamel = 0x365f61;
	const slot = -8;
	block(27, slot, 24.6, 12.8, 36, 16, graphite);
	block(28, slot, 26, 10, 34, 11, enamel);
	block(28, slot, 37, 11.5, 35, 2, nickel);
	for (const end of [-1, 1]) {
		const z = slot + end * 14.8;
		block(28, z, 39, 11, 4.6, 8.5, steel);
		block(28, z, 47.5, 10, 4, 1, nickel);
		shaft(33.5, z, 43, 2, 0.8, brass, true);
	}
	shaft(25, slot, 43, 3.1, 25, pewter);
	if (step) {
		const top = 41 + step * 3.75;
		m.box(28.5, slot, 40, 1.2, 23, top - 40, lamp(0xe3cd9d));
		// Registration band, edge perforations and punched fields.
		m.box(29.25, slot, top - 4, 0.65, 22.5, 2.8, lamp(0xbd492d));
		for (let row = 0; row < 4; row++) {
			const y = top - 9 - row * 5.5;
			if (y < 41) break;
			for (const p of [-9, 9, row % 2 ? -4 : 2])
				block(29.25, slot + p, y, 0.7, Math.abs(p) === 9 ? 2 : 5, 2, graphite);
		}
	}
	shaft(31.5, slot, 43, 2.1, 25, graphite);
	for (const z of [-10, 10]) shaft(31.5, slot + z, 43, 2.25, 3, brass);
	// Opposed pins index the ratchet by half a revolution per order.
	shaft(33.25, slot, 31.3, 5, 0.45, graphite, true);
	shaft(33.5, slot, 31.3, 4, 0.4, brass, true);
	for (const sign of [-1, 1]) {
		const phase = Math.PI * step / 8;
		shaft(33.75, slot + sign * 2.5 * Math.sin(phase), 31.3 + sign * 2.5 * Math.cos(phase), 1.1, 0.3, nickel, true);
	}
}

function body(m, rise) {
	instrumentPlinth(m);
	chamber(m, rise);
}

// Slide each working strip up behind the stationary silver sill. A preview
// gets a red leader, a final a green one. The trailing edge is unexposed.
function cassette(m, kind, step) {
	m.block(0, 32.66, 4.6, 12.7, 0.95, 15, graphite);
	if (kind === 'empty') {
		m.block(0, 33.25, 5.4, 11.3, 0.7, 13.4, iron);
		for (const y of [9, 13]) m.block(0, 33.7, y, 7, 0.55, 1.4, graphite);
		return;
	}
	for (const p of [-5.4, 5.4]) m.block(p, 33.45, 5, 1.35, 1, 14, pewter);
	if (kind === 'spool' || kind === 'stack') {
		const full = kind === 'stack';
		const edge = full ? lamp(0xff8250) : lamp(0x58f5ff);
		const height = 4.75 + step * 0.58;
		m.box(0, 33.7, 4.7, 11, 1.3, 1.8, edge);
		m.box(0, 33.35, 6, 8.4, 0.8, height, lamp(full ? 0xe14830 : 0x00a8bc));
		m.box(0, 33.92, 5 + height, 8.4, 0.6, 1.85, lamp(0xfff9e6));
		m.box(0, 34, 6, 3.2, 0.5, height - 1, edge);
		return;
	}
	if (kind !== 'ready') {
		const preview = kind === 'quick';
		const y = 6 + step * 0.56;
		m.box(0, 33.35, y, 8.4, 0.8, 4.58, preview ? lamp(0xea6048) : lamp(0x35aa9a));
		m.box(0, 33.84, y + 3.2, 8.2, 0.7, 1.8, lamp(0xeae6cb));
		m.box(0, 34, y + 0.2, 3.2, 0.55, 2.8, preview ? lamp(0xff6657) : lamp(0x55e3c1));
	}
	m.box(0, 33.7, 4.7, 11, 1.3, 1.8, kind === 'ready' ? nickel : kind === 'quick' ? lamp(0xff8160) : lamp(0x5ddaf3));
}

function film(m, loaded) {
	m.block(33.9, 0, 5, 1.8, 33, 14, iron);
	m.block(35, 0, 6, 0.8, 29, 12, graphite);
	if (loaded === 2) {
		// The local master is ready but the output shutter cannot open.
		m.box(35.7, 0, 10, 1, 25, 3.4, lamp(0xffac40));
		for (const z of [-6, 0, 6]) m.box(36.45, z, 10, 0.6, 2.5, 3.4, iron);
	} else if (loaded) {
		for (let h = 7; h < 15; h += 3) m.box(35.6, 0, h, 0.96, 22, 2.1, lamp(0xd5dfc6));
		m.box(36.25, 0, 7, 0.7, 5, 8, lamp(0x4fbd94));
		m.box(36.5, -8, 12.7, 0.6, 4, 2.5, lamp(0x8cf7ce));
	}
	for (const p of [-15, 15]) m.block(35.4, p, 6.2, 1, 1.7, 11.5, pewter);
}

// A render station has two opposed optical beds, repeated above the
// original roof jacks when a third or fourth slot is fitted. The tooling
// works in model space. The contact and tier pitch are exported with it.
const oxide = 0x98472e, enamel = 0xbc5d36, porcelain = 0xddd8c3;
const seat = 15 / pitch, gallery = 48 / pitch, hood = 64 / pitch;
export function modelMounts() {
	const contacts = [];
	for (let step = 0; step <= 4; step++) {
		const h = seat + step / pitch;
		contacts.push([projectPoint(-half, half, h), projectPoint(half, -half, h)]);
	}
	return { contacts, tier: -projectPoint(0, 0, gallery)[1], crown: -projectPoint(0, 0, hood)[1] };
}

function footing(m) {
	const span = half * 4;
	m.block(0, 0, 0, span, span, 2.5, graphite);
	for (const [width, height, depth, paint] of [
		[67, 2.5, 2, nickel], [65, 4.5, 7.6, iron],
		[66.4, 12.1, 1.3, pewter], [65, 13.4, 1.1, graphite],
	]) m.plate(width, height, finish(paint), depth);
	for (const axis of [false, true]) {
		const { box } = atAxis(m, axis);
		for (const u of [-28, 26]) {
			box(u, 32.6, 4.6, 5, 2.5, 7.2, oxide);
			box(u, 34, 7.1, 2.3, 0.7, 2.3, nickel);
		}
		box(9, 32.65, 5, 24, 0.8, 6.6, graphite);
		for (let i = 0; i < 6; i++) box(i * 3.7, 33.2, 5.7, 1.6, 0.8, 5, pewter);
	}
}

// Keep the two working faces open. The central hydraulic trunk carries
// the head and its twin splitters. A closed slot gets a louvred door.
function gantry(m) {
	m.block(-11, -11, 14, 40, 40, gallery + 0.1, graphite);
	m.block(8, 8, 14, 20, 20, gallery, steel);
	for (const axis of [false, true]) {
		const { box, shaft, post } = atAxis(m, axis);
		box(-11, 8.7, 15.5, 34, 3, 44, iron);
		box(-10, 10.45, 18, 30, 0.8, 38, graphite);
		for (let i = -22; i <= 2; i += 6) box(i, 11, 20, 1.9, 1.1, 32, steel);
		box(-30.5, 21, 13.5, 4.5, 18, gallery, steel);
		box(-30.5, 30.5, 17, 3.2, 1.2, gallery - 6, nickel);
		box(-30.5, 21, 54, 5.3, 19, 11, oxide);
		post(1.4, 19, 15, 3, gallery - 3, pewter);
		post(1.4, 19, 18, 3.7, 9, iron);
		box(9.5, 18.3, 14.4, 11, 2, gallery - 3, oxide);
		box(9.5, 19.5, 18.8, 8, 1.2, 32, graphite);
		for (let i = 0; i < 5; i++) box(9.5, 20.5, 22 + i * 5.4, 8.3, 1.4, 2.3, pewter);
		shaft(10, 20.6, 58.6, 4.1, 4, steel);
		shaft(10, 23, 58.6, 1.7, 1.8, nickel);
		box(-15, 12, 62, 31, 19, 8, iron);
		box(-15, 22, 62.5, 30, 1.9, 5.5, enamel);
		box(-15, 22.9, 61.7, 29, 1.1, 1.1, nickel);
		box(-15, 23.35, 64.3, 11, 1, 2, graphite);
	}
}

function crown(m) {
	m.plate(63, 70, finish(iron), 4);
	m.plate(66, 74, finish(oxide), 2.5);
	m.plate(65, 76.5, finish(nickel), hood - 76.5);
}

function shutter({ box, shaft }) {
	box(-half, 21.5, 14, 26, 18, 46, steel);
	box(-half, 30.7, 17, 24, 1.6, 39, iron);
	box(-half, 31.7, 19, 22, 0.6, 34, graphite);
	for (let i = 0; i < 5; i++) box(-half, 32.5, 21 + i * 6.5, 21, 1.5, 3.9, pewter);
	for (const side of [-1, 1]) {
		box(-half + 11 * side, 32, 17, 2, 1.4, 38, steel);
		for (const h of [18, 53]) shaft(-half + 11 * side, 32.5, h, 1.2, 1.8, nickel);
	}
}

// The intake shaft is directly under the scanner and behind the dial.
// Bake the dark pocket and the two edges that pass in front of its load.
function modelWell({ box }, lip) {
	const u = -half, v = half;
	const opening = 13;
	const edge = opening + 1;
	if (!lip) box(u, v, seat - 7.2, 2 * opening, 2 * opening, 1.2, graphite);
	const sign = lip ? 1 : -1;
	for (const [x, z, w, d] of [[u + sign * edge, v, 2, 28], [u, v + sign * edge, 28, 2]]) {
		box(x, z, seat - 6.6, w, d, 5.4, lip ? steel : iron);
		box(x, z, seat - 1.2, w, d, 1.05, lip ? pewter : steel);
	}
}

// Registration pins keep the pallet on the moving bed, independent
// of the short stroke of the optical head above it.
function platen({ box, post, shaft }, step) {
	const h = seat + step / pitch;
	box(-half, half, 12, 21.6, 21.6, 2.1, graphite);
	post(-half, half, 14.1, 8.6, h - 16.2, pewter);
	for (const d of [-9.4, 9.4]) {
		post(-half + d, half, 13, 1.6, h - 14, nickel);
		box(-half + d, half, h - 2.2, 2, 20.2, 3.4, iron);
		box(-half + d, half, h + 1.2, 2, 19, 0.7, nickel);
	}
	box(-half, half, h - 2.7, 20.6, 20.7, 1.65, steel);
	for (let j = -2; j <= 2; j++) shaft(-half + 3.65 * j, half, h - 1.4, 1.4, 18.1, rollerSteel(j));
}

// Swing the two shoes up from the edge of the roller tray. Their tips
// catch the carrier's lower rail and leave the model above it clear.
function grip({ box, shaft, bar }, step, front) {
	const sign = front ? 1 : -1;
	const u = -half + sign * 11.6;
	const v = half - sign * 11.6 + 1.2;
	const h = seat - 2;
	const angle = (7 - step) * Math.PI / 15;
	const slide = sign * 3.8 * Math.cos(angle);
	const rise = h + 4.8 - 9.2 * Math.sin(angle);
	box(u, v, h - 2.8, 4.4, 5.6, 4.1, iron);
	shaft(u, v, h, 2.75, 5.2, steel);
	shaft(u, v + 2.75, h, 1.55, 0.8, nickel);
	bar([u, v, h], [u - slide, v + slide, rise], 1.6, nickel);
	box(u - slide, v + slide, rise - 0.8, 4.4, 4.4, 2.8, pewter);
	box(u - slide, v + slide, rise + 1.65, 4.2, 4.2, 0.8, porcelain);
}

// The condenser seats above the work. A carriage runs down the outer
// pillar, with a narrow blue slit traversing the wireframe. Its stroke
// is shorter on the cone. The polished inner shoe retracts on release.
function projector({ box, post, shaft }, step) {
	const active = step > 0;
	const scan = (step - 1) % 9;
	const u = -half;
	const lower = active ? (step > 9 ? 40 : 35) / pitch : 57;
	box(-half, half, 60, 23, 7, 3.8, graphite);
	post(u, half, lower + 2, 2.9, 61 - lower, nickel);
	post(u, half, lower + 3, 5, 2, oxide);
	post(u, half, lower + 1, 4.4, 2, iron);
	post(u, half, lower, 3.9, 1.6, active ? lamp(0x8de6ff) : porcelain);
	const level = active ? 31 + scan * (step > 9 ? 2.15 : 1.55) : 54;
	box(-30.5, 28.2, level - 4, 6, 7.5, 9, oxide);
	box(-30.5, 32.2, level - 3, 5.5, 1, 7, enamel);
	shaft(-30.5, 33.4, level, 2.6, 2.1, graphite);
	shaft(-30.5, 34.6, level, 1.5, 0.8, nickel);
	box(-26.8, 27.5, level - 2, 3.7, 4, 4.7, pewter);
	if (active) {
		box(-26.1, 27.5, level - 1.2, 2.8, 3, 2.6, lamp(0xefffff));
		box(u + 0.8, 27.3, level, 17.2, 1.1, 0.95, lamp(0x4391b3));
		box(u + 9.6, half, level, 1.1, 21, 0.95, lamp(0x78aec5));
	}
}

// The spring-loaded paper indicator lives below its own bed. Hue follows
// the submitted payload. A distinct nickel catch holds the completed proof.
function dial({ box, shaft }, step) {
	const offset = -half;
	const lit = step > 0;
	const done = step === 1;
	const short = step < 12;
	const extent = done ? 10 : lit ? (step - 2) % 10 + 1 : 0;
	const tint = done ? 0x94f5af : short ? 0x60ffed : 0xff7650;
	box(offset, 31.1, 5.2, 24.9, 4.1, 10.6, iron);
	box(offset, 33.2, 5.7, 22.6, 1.4, 8, graphite);
	box(offset, 32.3, 14.1, 25, 3.2, 1.4, nickel);
	for (const n of [-11.5, 11.5]) shaft(offset + n, 34, 9.6, 1.5, 1.7, pewter);
	if (lit) {
		const width = extent * 1.95;
		box(offset - 9.7 + width / 2, 34.2, 7, width, 1, 5.4, lamp(tint));
		box(offset - 10 + width, 35, 6.8, 1.5, 0.8, 5.9, lamp(0xfff6c8));
	}
}

function tag({ box }) {
	box(-half, 30.1, 16, 14, 4.6, 3.7, iron);
	box(-half, 32.7, 16.2, 13, 1.1, 3.2, lamp(0xffb32d));
	for (const d of [-1, 1]) {
		box(-half + d * 7.7, 31.9, 14.8, 3, 2.7, 8.4, lamp(0xffcf47));
		box(-half + d * 7.7, 33.3, 19.6, 3.2, 0.8, 2.7, lamp(0xffefad));
	}
}

function renderTool(m, kind, step) {
	if (kind === 'modelBase') footing(m);
	else if (kind === 'modelTier') gantry(m);
	else if (kind === 'modelCap') crown(m);
	else {
		const side = atAxis(m, kind.endsWith('R'));
		const mechanism = kind.slice(0, -1);
		if (mechanism === 'gripFar' || mechanism === 'gripNear') grip(side, step, mechanism === 'gripNear');
		else if (mechanism === 'well' || mechanism === 'wellLip') modelWell(side, mechanism === 'wellLip');
		else ({ shutter, platen, projector, dial, tag })[mechanism](side, step);
	}
}

export function taskFrame(kind, step, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (kind === 'body' || kind === 'reelBody') body(m, kind === 'body' ? 0 : headRise);
		else if (kind === 'rim' || kind === 'reelRim') rim(m, kind === 'rim' ? 0 : headRise);
		else if (kind === 'timer' || kind === 'needle') chronometer(m, kind, step, count, scene);
		else if (kind === 'orderReader') orderReader(m, step);
		else if (kind === 'chart') chartRecorder(m, step);
		else if (kind === 'trip') m.box(0, 25, 33, 22, 1, 4.6, lamp(0xffe7a1));
		else if (kind === 'plinth') instrumentPlinth(m);
		else if (kind === 'reader') reader(m, step);
		else if (kind === 'filmLift') filmLift(m, !!step);
		else if (kind === 'lamp')
			atAxis(m, !!step).box(-16, 32.55, 24.6, 17, 0.8, 2, lamp(step ? 0x79efc9 : 0x93dafa));
		else if (kind === 'collar') collar(m, step);
		else if (kind === 'film') film(m, step);
		else if (kind.startsWith('model') || kind.endsWith('R') || kind.endsWith('L')) renderTool(m, kind, step);
		else cassette(m, kind, step);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
