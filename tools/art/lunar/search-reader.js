// A microfilm reader with four optical benches. Desk and service deck
// have the same casting, bearings, lens and camera.
import * as T from 'three';
import { hoist } from './pallet-fittings.js';
import { atAxis } from './pallet-cutaway.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { iron, dark, nickel, pewter, ivory, ice, mint, lamp, tau } from './mechanics.js';

const teal = 0x318a96, navy = 0x294d64, amber = 0xf4b04a, brass = 0xc48954;
const pitch = 24 * Math.SQRT2;
const bays = [0, 1, 2, 3].map(i => ({
	x: ((i & 1) - 0.25) * pitch,
	z: ((i >> 1) - 0.25) * pitch,
	y: i < 2 ? 33 : 24,
}));
export const seats = bays.map(b => projectPoint(b.x, b.z, b.y));

function circle(r) {
	const face = new T.Shape();
	face.absarc(0, 0, r, 0, tau);
	return face;
}
function housing(m) {
	m.plate(70, 6, dark, 2);
	m.plate(85, 8, pewter, 2);
	m.plate(86, 10, iron, 9);
	m.plate(87, 19, teal, 2);
	m.plate(86, 21, nickel, 1);
	m.plate(84, 22, dark, 1);
	for (const side of [-1, 1]) {
		m.block(0, side * 43, 11, 55, 1, 7, navy);
		m.block(side * 43, 0, 11, 1, 55, 7, navy);
		for (let d = -23; d <= 23; d += 5) {
			m.block(d, side * 43.5, 11, 2, 1, 6, pewter);
			m.block(side * 43.5, d, 11, 1, 2, 6, pewter);
		}
	}
	// Split drum behind the glass, with a punched scale on each shelf.
	m.block(-1, -34, 23, 79, 15, 15, navy);
	m.block(-1, -34, 38, 80, 15, 2, nickel);
	m.block(0, -38, 40, 17, 9, 30, iron);
	m.profile(circle(27), 0, -42, 64, 11, dark);
	m.profile(circle(26), 0, -31, 64, 1.5, nickel);
	for (let i = -1; i <= 1; i++) {
		const h = 64 + i * 15;
		const lo = i * 15 - 6.6, hi = lo + 13.2;
		const half = y => Math.sqrt(25 * 25 - y * y);
		const mid = 2 * half(i * 15) - (half(lo) + half(hi)) / 2;
		const segment = new T.Shape();
		segment.moveTo(-half(lo), -6.6);
		segment.lineTo(half(lo), -6.6);
		segment.quadraticCurveTo(mid, 0, half(hi), 6.6);
		segment.lineTo(-half(hi), 6.6);
		segment.quadraticCurveTo(-mid, 0, -half(lo), -6.6);
		m.profile(segment, 0, -29.5, h, 6, [teal, navy, amber][i + 1]);
		m.block(0, -23.4, h - 2.6, 22, 0.7, 4.4, dark);
		for (let j = -4; j <= 4; j++)
			m.block(j * 2.3, -22.9, h - 2, 1, 0.6, j % 3 ? 2 : 3, ivory);
	}
	for (const sign of [-1, 1]) {
		const x = sign * 33;
		m.post(x, -33, 40, 6, 20, navy);
		for (const y of [41, 52, 59]) m.post(x, -33, y, 6.6, 2, nickel);
		m.post(x, -33, 61, 4.5, 3, brass);
		m.tube([[x,-27,54],[x,-23,54],[x,-19,48],[x,-19,38]], 1.6, brass);
	}
	for (const d of [36, 41]) m.strut([-33,-18,d], [33,-18,d], 1.3, nickel);
	// Vented return duct on the free side of the square base.
	m.block(-34, 6, 23, 13, 64, 8, navy);
	for (let i = 0; i < 12; i++) m.block(-34, -20 + i * 4, 31, 9, 1, 1, pewter);
	for (const b of bays) {
		m.block(b.x, b.z, 22, 31, 31, b.y - 22.2, iron);
		m.block(b.x, b.z, b.y - 0.2, 27, 27, 0.2, dark);
		for (const side of [-1,1]) {
			m.block(b.x, b.z + side * 13, b.y, 31, 3, 1.4, pewter);
			m.block(b.x + side * 13, b.z, b.y, 2, 23, 1, nickel);
		}
	}
}

function lens(m, x, busy) {
	m.block(x, -18, 34, 13, 6, 10, iron);
	m.strut([x + 5,-16,42], [x,-16,55], 2.4, brass);
	for (const [z, r, d, color] of [[-21,14,4.94,iron],[-16,13.6,1.54,brass],[-14.4,12.4,1.94,ivory],[-12.4,10.6,1,navy]]) {
		const rim = circle(r);
		rim.holes.push(circle(9.6 + (z + 21) * 0.08));
		m.profile(rim, x, z, 64, d, color);
	}
	m.tube([[x - 7,-11,66],[x - 5,-11,69],[x - 1,-11,72]], 0.94, ivory);
	if (busy) m.box(x, -18, 57, 1.2, 1, 14, lamp(ice));
	m.box(x, -14.8, 37, 7, 1, 3, busy ? lamp(mint) : dark);
}

// A light shoe on either side of the load, joined by the optical slit.
// Split at the carrier so the back rail never paints over the part.
function shoe(m, b, travel, near, lit) {
	const x = b.x + travel, z = b.z + (near ? 13 : -13);
	m.block(x, z, b.y + 1.4, 6, 4, 3, navy);
	m.post(x, z, b.y + 4.4, 1.6, 6, nickel);
	m.post(x, z, b.y + 10.4, 2.2, 2.5, brass);
	m.box(x, z, b.y + 12.9, 3, 3, 1.3, lit ? lamp(ice) : iron);
	if (near && lit) m.box(x, b.z, b.y + 11, 0.9, 24, 0.7, lamp(0xffcf82));
}

// Twin enamel marks distinguish a revised result at the sending contact.
function contact(m, b, light, revised) {
	m.block(b.x, b.z + 14.5, b.y - 1.2, 14, 3, 3.2, navy);
	m.box(b.x, b.z + 14.5, b.y + 2, 11, 3, 1.6, light ? lamp(light) : pewter);
	if (revised) for (const x of [-2, 2])
		m.block(b.x + x, b.z + 14.5, b.y + 3.6, 1.5, 3, 1.5, ivory);
}

function indicator(m, state) {
	for (let j = 0; j < 3; j++) {
		const z = 22 + j * 6;
		m.block(-34, z, 31, 10, 5, 2, dark);
		m.box(-34, z, 33, 7, 3, 1, state === j + 1 ? lamp([mint, amber, 0xff715e][j]) : pewter);
	}
}

export function deskSearch(m, q) {
	housing(m);
	lens(m, -14 + 28 * q.stroke, q.state === 'work');
	indicator(m, q.state === 'idle' ? 0 : q.gap ? 3 : 1);
	const tool = atAxis(m, false);
	for (const b of bays) {
		hoist({ box: (x, z, y, ...dims) => tool.box(x + b.x, z + b.z, y + b.y, ...dims) }, 0);
		contact(m, b);
		for (const near of [false, true]) shoe(m, b, -12, near, false);
	}
	return [33, -33, 64];
}

export function searchFrame(layer, pose, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (layer === 'body') housing(m);
		else if (layer === 'lens') lens(m, pose ? (pose - 1) * 2 - 14 : -14, pose > 0);
		else if (layer === 'contact') contact(m, { x: 0, y: 0, z: 0 }, pose[0], pose[1]);
		else if (layer === 'indicator') indicator(m, pose);
		else shoe(m, { x: 0, y: 0, z: 0 }, pose ? (pose - 1) * 2 - 12 : -12, layer === 'front', pose > 0);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
