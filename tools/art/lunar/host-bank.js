// Launch range switchgear. Each three-pole cassette represents three hosts,
// irrespective of how many Pods the scheduler has actually placed on them.
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, ivory, lamp, panel } from './mechanics.js';

const cobalt = 0x396f94, oxide = 0xb95131, copper = 0xc57c48;
const dial = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

function enclosure(m, paint) {
	for (const [edge, y, color, h] of [
		[67, 0, dark, 2], [66, 2, pewter, 2], [64, 4, iron, 3],
		[62, 7, paint, 56], [64, 63, nickel, 1.5], [63, 64.5, paint, 3.5], [57, 68, iron, 1.2],
	]) m.plate(edge, y, color, h);
	for (const x of [-29, 29]) for (const z of [-29, 29]) {
		m.post(x, z, 4, 2.6, 61, paint);
		for (const y of [6, 60.7]) m.post(x, z, y, 2.9, 2.1, nickel);
		m.hex(x * 0.94, z * 0.94, 68, 1.9, 1.3, nickel);
	}
}

// The front and right faces are different real surfaces of the same housing.
// Read each face from the top down, one bank of three at a time.
function panelBank(m, right, contacts) {
	function bar(u, v, y, w, d, h, tint) {
		if (right) return m.box(v, -u, y, d, w, h, tint);
		return m.box(u, v, y, w, d, h, tint);
	}
	function pin(u, v, y, r, length, tint) {
		return m.shaft(right ? v : u, right ? -u : v, y, r, length, tint, right);
	}
	function point(u, v, y) {
		return right ? [v, -u, y] : [u, v, y];
	}
	bar(0, 31, 8.5, 52, 2, 53, iron);
	for (let row = 0; row < 3; row++) {
		const y = 52 - 17 * row;
		bar(0, 32.4, y - 7.6, 51, 1.6, 15.3, dark);
		bar(0, 33, y - 7.7, 50, 2.1, 1.2, pewter);
		for (let col = 0; col < 3; col++) {
			const u = (col - 1) * 16;
			const state = contacts[(right ? 9 : 0) + row * 3 + col];
			bar(u, 33.1, y - 6, 13.5, 1.8, 12, iron);
			bar(u, 34, y - 4.8, 11, 1.1, 9.6, dark);
			if (state === 'ready') {
				// The round pilot is visible only with the starter seated.
				pin(u, 34.9, y, 5.2, 1.5, 0x227452);
				pin(u, 35.9, y, 4.15, 1.1, nickel).material = lamp(0x81fab0);
			} else if (state === 'boot' || state === 'cool') {
				// A blue key pulled down is still on the rental bill, but
				// neither it nor a raised starter can take any more work.
				bar(u, 34.9, y - (state === 'boot' ? 5.3 : 1.8), 3.4, 1.15, 6.4, lamp(nickel));
				if (state === 'boot') bar(u, 35.1, y + 0.5, 10, 2.3, 4.8, lamp(0xffb447));
				else bar(u, 35.1, y - 4.3, 10, 2.3, 4.8, lamp(0x6fcaff));
			} else if (state === 'off') {
				for (const d of [-4.6, 4.6])
					m.strut(point(u - 4.2, 35.4, y - d), point(u + 4.2, 35.4, y + d), 1.5, iron)
						.material = lamp(0xff5544);
			} else {
				bar(u, 34.6, y - 0.8, 7.7, 0.7, 1.6, 0x45505a);
			}
		}
	}
}

function counter(m, paint, ready, stroke) {
	// The meter always shows ready units. A spring indicator rises and
	// returns when a contact changes, without delaying the reading.
	m.profile(panel(0, 15, 54, 30, 5), -1, -5, 69.2, 26, paint);
	m.block(-1, 21.3, 71, 47, 1.8, 26, nickel);
	for (const [x, digit] of [[-12, Math.floor(ready / 10)], [10, ready % 10]]) {
		m.block(x, 22.3, 72.2, 20.5, 2, 23.8, dark);
		const segment = (bit, u, y, w, h) => {
			const tint = dial[digit] & (1 << bit) ? 0xffe6a4 : 0x302c25;
			m.box(x + u, 23.6, y, w, 0.8, h, lamp(tint));
		};
		for (const [i, y] of [[0, 91.5], [6, 82.7], [3, 73.9]]) segment(i, 0, y, 10, 2.6);
		for (const [i, u, y] of [[1, 5.7, 85.5], [2, 5.7, 76.7], [4, -5.7, 76.7], [5, -5.7, 85.5]])
			segment(i, u, y, 2.9, 5.7);
	}
	m.block(26, 8, 72.4, 1.8, 18.2, 23.6, iron);
	m.block(27, 8, 74, 1, 14, 20.6, dark);
	for (const z of [3, 13]) m.post(27.8, z, 74.6, 0.86, 19.6, nickel);
	const h = 75.2 + stroke * 12;
	m.block(28.3, 8, h, 2.9, 12.6, 5.8, copper);
	m.box(30, 8, h + 0.8, 0.95, 11, 4.2, lamp(ivory));
	m.block(-1, 8, 99.2, 42, 19, 1.1, pewter);
	for (let i = -3; i <= 3; i++) m.block(i * 5, 8, 100.3, 2.5, 13, 0.4, dark);
}

function aerials(m) {
	// The two banks of leased capacity share an antenna coupler and
	// ceramic-insulated whips, with short copper service loops behind them.
	m.block(0, -18, 69.2, 47, 16, 11, iron);
	for (const x of [-19, 19]) {
		m.post(x, -18, 80.2, 6, 13.6, cobalt);
		for (const y of [83, 87, 91]) m.post(x, -18, y, 6.6, 2, ivory);
		m.post(x, -18, 93.8, 1.45, 21, nickel);
		m.post(x, -18, 114.8, 2.5, 3, 0xc25b39);
		m.tube([[x, -12, 85], [x, -8, 94], [x * 0.5, -8, 94], [x * 0.5, -5, 91]], 1.65, copper);
	}
}

function transformer(m) {
	// Owned equipment is hard-wired. A heavy clamp spans the insulated
	// copper windings instead of a second, rentable panel.
	m.block(31.1, 0, 10, 2, 51, 49.8, dark);
	for (const z of [-15, 0, 15]) {
		m.post(32.1, z, 14, 5.4, 40, iron);
		for (let i = 0; i < 5; i++) m.post(32.1, z, 18 + i * 6.3, 6.8, 4.2, 0xe79555);
		for (const y of [15.8, 48.8]) m.post(32.1, z, y, 6.1, 1.7, nickel);
	}
	for (const y of [11, 54]) {
		m.block(34.3, 0, y, 8.8, 48, 4.8, nickel);
		for (const z of [-18, 18]) m.shaft(39, z, y + 2.4, 2.2, 2, iron, true);
	}
	m.block(39.6, 0, 15.8, 2.3, 7.2, 38.2, oxide);
	m.shaft(40.8, 0, 35, 5.9, 1.5, dark, true);
	m.shaft(41.8, 0, 35, 4.2, 2.5, nickel, true);
	m.block(43.2, 0, 34.2, 0.65, 6.8, 1.6, iron);
	for (const x of [-16, 16]) {
		m.post(x, -16, 69.2, 10, 15, oxide);
		for (const y of [72, 81]) m.post(x, -16, y, 10.7, 1.9, pewter);
		m.hex(x, -16, 84.2, 6, 3.6, nickel);
	}
	m.tube([[-16, -16, 87.8], [-16, -16, 93], [-10, -16, 98], [10, -16, 98],
		[16, -16, 93], [16, -16, 87.8]], 2.3, copper);
}

export function bankFrame(owned, contacts, ready, stroke, reverse) {
	return releaseFrame((m, next, move, scene) => {
		const start = next(), paint = owned ? oxide : cobalt;
		enclosure(m, paint);
		panelBank(m, false, contacts);
		if (owned) transformer(m);
		else {
			panelBank(m, true, contacts);
			aerials(m);
		}
		counter(m, paint, ready, stroke);
		for (let i = start; i < next(); i++) scene.children[i].renderOrder = reverse ? next() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
