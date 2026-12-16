// Two-tile service bench sized to the same skid as the removable host
// appliance. The exposed sides carry four film gates and a receiving bin.
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { iron, nickel, pewter, lamp } from './mechanics.js';
import { atAxis, rollerSteel } from './pallet-cutaway.js';

const graphite = 0x16212a, steel = 0x485764;
const half = 12 * Math.SQRT2, bed = 27.1;
const pitch = Math.sqrt(1 - (14 / 24) ** 2);

// The two wells sit on opposite half-tile centres. Turn the load at the
// front stop, under the optical head. The left rollers follow +X, the
// right ones -Z. Both rise through the same casing as the job cassettes.
function chamber(m) {
	m.block(-12, -12, 24.6, 39, 39, 34.6, graphite);
	for (const reverse of [false, true]) {
		const { box, shaft } = atAxis(m, reverse);
		box(-half, half, 24.6, 23.5, 23.5, 0.56, pewter);
		box(-half, half, 25.16, 21, 21, 0.35, graphite);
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

// Cover the nose of the open chamber last. The side columns, upper
// header and low retaining rail hide the actual edges of the carton.
function rim(m) {
	for (const reverse of [false, true]) {
		const { box, shaft } = atAxis(m, reverse);
		box(-30, 30, 24.6, 5.2, 5.2, 34.6, steel);
		box(-30, 32.8, 27, 2.2, 0.8, 29, pewter);
		box(-30, 30, 25, 6.6, 6.6, 5, nickel);
		box(-30, 30, 53, 6.6, 6.6, 6, iron);
		box(0.5, 30.5, 24.6, 53, 4, 2.7, iron);
		box(0.5, 30.5, 27.3, 53, 3, 0.8, nickel);
		box(-16, 32.55, 24.6, 17, 0.8, 2, pewter);
		for (const u of [6, 21]) shaft(u, 32.8, 25.8, 1.1, 0.9, pewter);
	}
	// Machine head bolts onto this plate at 51 projected pixels.
	m.plate(66, 59.2, finish(graphite), 1.6);
	m.plate(66.6, 60.8, finish(pewter), 1.2);
	m.plate(64, 62, finish(iron), 51 / pitch - 62);
}

function collar(m, step) {
	const height = 53 - step * 1.35;
	m.post(half, half, height, 8.5, 60 - height, pewter);
	m.post(half, half, height - 3, 11.5, 3, iron);
	m.drum(half, half, height - 4.6, 10.5, 1.6, step === 4 ? lamp(0xacf2df) : finish(nickel));
}
function body(m) {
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
	// The side rails accept either the queue pickup lenses or film output.
	m.block(32.6, 0, 5, 0.8, 47, 14, graphite);
	for (let p = -21; p <= 21; p += 4.2) m.block(33.2, p, 6, 0.96, 2, 12, pewter);
	chamber(m);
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
	if (loaded) {
		for (let h = 7; h < 15; h += 3) m.box(35.6, 0, h, 0.96, 22, 2.1, lamp(0xd5dfc6));
		m.box(36.25, 0, 7, 0.7, 5, 8, lamp(0x4fbd94));
		m.box(36.5, -8, 12.7, 0.6, 4, 2.5, lamp(0x8cf7ce));
	}
	for (const p of [-15, 15]) m.block(35.4, p, 6.2, 1, 1.7, 11.5, pewter);
}

export function taskFrame(kind, step, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (kind === 'body') body(m);
		else if (kind === 'rim') rim(m);
		else if (kind === 'lamp')
			atAxis(m, !!step).box(-16, 32.55, 24.6, 17, 0.8, 2, lamp(step ? 0x79efc9 : 0x93dafa));
		else if (kind === 'collar') collar(m, step);
		else if (kind === 'film') film(m, step);
		else cassette(m, kind, step);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
