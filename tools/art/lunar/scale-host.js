// A single rental occupies one tile. The two ledges retain the same
// position as the deck rises and the Node.js rotor seats in its collet.
import * as T from 'three';
import { apiHost } from './api-host.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp, tau } from './mechanics.js';

const blue = 0x336ca3, ocean = 0x204561;
const teal = 0x168579;
const brass = 0xc4863c, amber = 0xffae37, mint = 0x88ffe1;
const black = 0x0e1a26, shock = 0xff4d38;

function ledges(m, y, reserved) {
	// These twist locks on the two outside corners remain visible even
	// when the next rack in front is running with its head extended.
	for (const s of [-1, 1]) {
		const x = s * 11.7, z = -x;
		m.block(x, z, y, 6.8, 6.8, 1.1, dark);
		if (!reserved) {
			m.post(x, z, y + 1.1, 1.9, 0.95, pewter);
			continue;
		}
		m.block(x, z, y + 1.1, 5.7, 5.7, 4, brass);
		m.box(x, z, y + 5.1, 6.6, 6.6, 1.1, lamp(0xffdc82));
		m.box(x, z, y + 6.2, 2, 5.2, 0.7, brass);
	}
}

function foundation(m, phase, reserved, renderer, guide = 9.2) {
	const enabled = phase !== 'disabled';
	m.plate(33.5, 0, black, 1.4);
	m.plate(32.9, 1.4, enabled ? pewter : iron, 0.85);
	m.plate(31.5, 2.25, enabled ? ocean : 0x283746, 0.8);
	if (phase !== 'empty' && enabled) return true;
	// A booked but cold socket still owns the raised guide posts. Keep
	// the brass visible over the front neighbour in a crowded bank.
	if (reserved) for (const side of [-1, 1]) {
		m.block(11.7 * side, -11.7 * side, 3.05, 5.8, 5.8, guide - 3.05, iron);
	}
	ledges(m, reserved ? guide : 3.05, reserved);
	if (!enabled) {
		// The steel blank has no power jack.
		for (const z of [-3, 3]) m.block(0, z, 3.05, 17, 1.6, 0.65, dark);
	} else {
		m.hex(0, 0, 3.05, 11, 1.1, renderer ? teal : 0x40719a);
		m.hex(0, 0, 4.15, 9.1, 0.65, dark);
		for (const s of [-1, 1]) m.box(s * 3, 0, 4.8, 2.6, 8.5, 0.55, lamp(renderer ? 0x5cbca8 : 0x679aba));
	}
	return false;
}

function chassis(m, y, phase, enamel) {
	const cold = phase === 'offline' || phase === 'unavailable';
	const light = phase === 'starting' ? amber : cold ? 0x43505b : 0x91e7ff;
	m.plate(29.2, 3.05, cold ? iron : enamel, y - 4.3);
	for (const side of [false, true]) {
		const block = (u, width, h, wide, tint) => m.box(side ? 14.8 : u, side ? u : 14.8,
			h, side ? 1 : width, side ? width : 1, wide, tint);
		for (const p of [-7, -3, 1]) block(p, 2.6, 3.3, y - 4.9, dark);
		block(6.6, 5, 3.4, y - 5, iron);
		block(6.6, 4.2, y - 3.7, 1.9, lamp(light)).position[side ? 'x' : 'z'] += 0.28;
	}
	m.plate(31, y - 1.25, cold ? pewter : nickel, 1.25);
	m.plate(29.8, y, cold ? iron : enamel, 1.1);
	m.hex(0, 0, y + 1.1, 13.9, 1.65, cold ? dark : ocean);
	m.hex(0, 0, y + 2.75, 11.65, 0.8, black);
}

function shutter(m, y, phase, t, enamel) {
	if (phase === 'offline') {
		// Locked breaker. Its diagonal arms stay visible above the hood.
		m.post(0, 0, y, 11.5, 2.4, 0x552e39);
		m.post(0, 0, y + 2.4, 10.8, 0.6, dark);
		m.box(0, 0, y + 3, 17, 4.3, 1.4, lamp(shock));
		m.box(0, 0, y + 4.4, 4.3, 17, 1, lamp(shock));
	} else if (phase === 'unavailable') {
		m.post(0, 0, y, 11.5, 2.1, dark);
		m.block(0, 0, y + 2.1, 21, 8, 2, iron);
		for (const x of [-7, 0, 7])
			m.box(x, 0, y + 4.1, 3.5, 7.1, 1.2, lamp(0xd58051)).rotation.y = 0.32;
	} else {
		m.post(0, 0, y, 6.9, 1, phase === 'starting' ? lamp(amber) : iron);
		m.post(0, 0, y + 1, 4.7, 0.4, dark);
		for (const s of [-1, 1]) {
			const z = s * (4 + 6.4 * t);
			m.block(0, z, y + 1.4, 17.2, 7.5, 1.7, phase === 'starting' ? pewter : enamel);
			m.box(0, z - s * 2, y + 3.1, 13, 2.6, 0.8, lamp(phase === 'starting' ? amber : 0x75b4dd));
		}
	}
}

// The renderer exposes a curved screen one stripe at a time. Its scan bow
// rides a round track, with a powered shoe on one end and a return bearing
// on the other. Both shoulders sit clear of the fixed reservation lugs.
function projector(m, y, phase, t) {
	const cold = phase === 'warming', hot = phase === 'overload';
	const active = phase === 'busy' || hot;
	const h = y + (cold ? t : 1) * 1.2;
	const band = cold ? amber : hot ? shock : active ? mint : 0x4cb2a0;
	m.post(0, 0, y, 9.8, h + 0.6 - y, pewter);
	m.post(0, 0, h + 0.6, 13.3, 0.55, dark);
	m.post(0, 0, h + 1.15, 13.1, 1.35, lamp(band));
	m.post(0, 0, h + 2.5, 12.6, 0.5, black);
	const base = h + 3;
	m.part(new T.SphereGeometry(10, 32, 14, 0, tau, 0, Math.PI / 2), 0, 0, base,
		cold ? 0x36685f : active ? 0x34dcc4 : 0x23aa9b).scale.y = 0.6;
	const turn = active ? tau * t : 0;
	const sweep = (radius, wire, tint) => {
		const bow = m.part(new T.TorusGeometry(radius, wire, 12, 32, Math.PI), 0, 0, base, tint);
		bow.rotation.y = turn;
		bow.scale.y = 0.62;
	};
	sweep(11.7, 1.6, dark);
	sweep(12.83, 1.28, cold ? lamp(amber) : active ? lamp(hot ? shock : 0xfff3d4) : nickel);
	for (const s of [-1, 1]) {
		const x = s * 11.8 * Math.cos(turn), z = -s * 11.8 * Math.sin(turn);
		m.post(x, z, base - 0.65, 2.8, 2.8, iron);
		m.post(x, z, base + 2.15, 2.45, 1.3, s === 1 ? lamp(band) : pewter);
	}
}

// The optional memory reader occupies the free corner between the two
// retaining shoes. Two right-angle scales show the same local cache line.
// Springs lift the ivory slide while fetching. A loaded glass block seats
// on the lower stop, leaving the CPU and its overload ring visible.
function memoryReader(m, y, state) {
	const filling = state === 'fetching';
	const glass = { blue: 0x3e9bff, orange: 0xff7c24, loaded: 0x92ffcb }[state];
	const rise = filling ? 3 : glass ? 1.5 : 0;
	const a = 12.4;
	m.block(a, a, y + 1.1, 8.5, 8.5, 2.3, ocean);
	m.block(a, a, y + 3.4, 8.9, 8.9, 1.4, nickel);
	m.block(a, a, y + 4.8, 8.1, 8.1, 1.4, black);
	if (state === 'open' || state === 'sharing') {
		// The striped yoke matches the front of the program cassette.
		// An empty clip leaves a dark gap. A second caller closes it.
		const closed = state === 'sharing';
		if (closed) m.box(a, a, y + 6.2, 7, 7, 4, lamp(0xfff0c4));
		for (const sign of [-1, 1]) {
			const x = a + sign * (closed ? 2.1 : 3.1);
			const stop = closed ? 10.2 : 6.2;
			m.block(x, a, y + stop, 2.5, 8.2, 2.3, 0xd45539);
			m.box(x, a, y + stop + 2.3, 2.6, 8.3, 1, lamp(0xff7649));
			m.box(x, a, y + stop + 3.3, 2.7, 2.8, .6, lamp(0xffebc7));
		}
		return;
	}
	m.box(a, a, y + 6.2, 6.9, 6.9, 1.5 + rise, glass ? lamp(glass) : filling ? lamp(0xfff0c4) : dark);
	if (glass || filling) {
		m.box(a, a, y + 7.7 + rise, 2.7, 2.7, 0.6, lamp(filling ? 0x43505b : 0xfff5cc));
	} else {
		for (const s of [-1, 1]) {
			m.block(a + s * 2.6, a, y + 7.7, 1.3, 6.7, 1, state === 'expired' ? brass : pewter);
		}
	}
}

export function scaleHost(phase, reserved, step, reverse, renderer = false, memory) {
	const cabinet = renderer ? undefined : apiHost;
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		if (foundation(m, phase, reserved, renderer, cabinet?.guide)) {
			const t = step / 5;
			const y = cabinet ? cabinet.height(phase, t) : phase === 'starting' ? 6.6 + t * 4 : 10.6;
			const enamel = renderer ? teal : blue;
			(cabinet?.chassis ?? chassis)(m, y, phase, enamel);
			ledges(m, y + 1.1, reserved);
			if (phase === 'ready' || phase === 'busy' || phase === 'overload' || phase === 'warming') {
				const tool = renderer ? projector : apiHost.spindle;
				tool(m, y + 3.55, phase, phase === 'warming' ? t : step / 12);
				if (memory && phase !== 'warming') memoryReader(m, y, memory);
			} else shutter(m, y + 3.55, phase, phase === 'starting' ? t : 1, enamel);
		}
		const v = new T.Vector3();
		for (let i = start; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.renderOrder = reverse ? count() - i : i;
			mesh.updateMatrix();
			const p = mesh.geometry.attributes.position;
			for (let j = 0; j < p.count; j++) {
				v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrix);
				if (Math.max(Math.abs(v.x), Math.abs(v.z)) >= 12 * Math.SQRT2 || v.y < -0.0001)
					throw new Error('Outside host ' + phase + ' at ' + v.toArray());
			}
		}
	}, 48, 48, 24, 32, 6).data;
}
