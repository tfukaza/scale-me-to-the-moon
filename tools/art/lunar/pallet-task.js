// Two-tile service bench sized to the same skid as the removable host
// appliance. The exposed sides carry four film gates and a receiving bin.
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { iron, nickel, pewter, lamp } from './mechanics.js';

const graphite = 0x16212a, steel = 0x485764, green = 0x416456;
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
		else if (kind === 'film') film(m, step);
		else cassette(m, kind, step);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
