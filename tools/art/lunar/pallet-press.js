// Twin infeed carriages. The left one elevates the tank into the ram,
// while the right one seats the nozzle on the centreline.
import * as T from 'three';
import { nodeRack } from './guestbook.js';
import { nodePitch } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

const pine = 0x22583c,
	jade = 0x49945f,
	leaf = 0x82cd84;
const edge = 0xebac52;
const roof = 12 + nodePitch,
	bed = roof + 11,
	inset = 7;
const tilt = Math.asin(14 / 24),
	pixel = 1 / Math.cos(tilt);
export const offset = Math.round(inset * Math.sin(tilt) - bed / pixel);
const axis = new T.Vector3(0, 1, 0);
function front(mesh) {
	mesh.position.applyAxisAngle(axis, Math.PI / 4);
	mesh.rotateOnWorldAxis(axis, Math.PI / 4);
	return mesh;
}

// The left piston stays outside the moving anvil. Only the light shoe
// crosses above the bed. Positive left/right offsets are measured from
// the central die in the same projected pixels as the cargo.
function carriages({ post, ring, box }, { left, right, rise }) {
	const home = -18;
	const x = -left;
	const y = bed + rise * pixel;
	for (const lane of [home, 0, -home]) {
		post(lane, inset, bed - 3, 9, 3, iron);
		post(lane, inset, bed, 8, 0.7, dark);
		ring(lane, inset, bed, 8.2, 0.8, pewter);
	}
	if (rise) {
		post(home, inset, bed, 2.6, y - bed, nickel);
		box((x + home) / 2, inset, y - 1.8, x - home + 5, 4, 1.8, iron);
	}
	post(x, inset, y + 0.75, 6, 0.7, iron);
	ring(x, inset, y + 1, 6, 0.85, nickel);
	post(right, inset, bed + 0.75, 8.3, 0.8, iron);
	post(right, inset, bed + 1.55, 7.6, 0.3, dark);
	ring(right, inset, bed + 1.5, 8, 0.95, edge);
}

function tooling(m, pose) {
	const { signal: index, ram, latch } = pose;
	nodeRack(m, 1);
	const pin = bed + ram * pixel;
	const crown = bed + 69;
	const signal = index >= 6 ? lamp(0xff493c) : index === 5 ? lamp(0x7eff97) : index ? lamp(0xffc060) : pewter;
	const box = (...args) => front(m.box(...args));
	const post = (...args) => front(m.post(...args));
	const ring = (...args) => front(m.ring(...args));

	m.hex(0, 0, roof, 35, 2, pine);
	m.hex(0, 0, roof + 2, 34, 3, jade);
	m.hex(0, 0, roof + 5, 33, 1, leaf);
	m.hex(0, 0, roof + 6, 32, 1, dark);
	for (const sign of [-1, 1]) {
		// Cast side columns, piston guides and two stop lamps.
		const u = 26 * sign;
		box(u, -10, bed - 5, 10, 12, 14, pine);
		post(u, -10, bed + 6, 3, 62, iron);
		post(u, -10, bed + 9, 3.5, 54, nickel);
		for (const h of [bed + 6, crown - 9]) {
			post(u, -10, h, 5.5, 6, jade);
			ring(u, -10, h + 6, 4.5, 1, nickel);
		}
		box(u, -10, crown - 5, 11, 12, 9, jade);
		box(u, -10, crown + 4, 11, 12, 1, leaf);
		box(u, -3, crown - 4, 8, 2, 6, dark);
		box(u, -1.9, crown - 3, 6, 1, 4, signal);
		box(0, inset + sign * 6, bed - 4, 56, 3, 3, pewter);
	}
	carriages({ post, ring, box }, pose);

	// A failed fit trips a sprung stop between the two ways. Leave it
	// latched after the carriers separate so both keys remain inspectable.
	if (latch) {
		const height = latch;
		post(0, inset, bed - 2, 4, height + 2, dark);
		post(0, inset, bed + height - 1, 5, 2, nickel);
		box(0, inset + 4, bed + 1, 4, 1, height - 2, signal);
		box(0, inset + 4, bed + height - 4, 8, 1, 3, signal);
	}

	// Fixed crosshead with the Node.js enamel plate over a telescoping ram.
	box(0, -10, crown - 4, 42, 9, 8, pine);
	box(0, -10, crown + 4, 40, 9, 1, leaf);
	box(0, -2, crown - 4.2, 18, 21, 8, jade);
	post(0, inset, crown - 5, 12, 10, pine);
	post(0, inset, crown + 5, 10, 2, jade);
	post(0, inset, crown + 7, 7, 1, nickel);
	box(0, inset + 10, crown - 1, 20, 4, 14, pine);
	box(0, inset + 12, crown, 18, 1, 12, jade);
	for (const [x, y, w, h] of [
		[-2, -3, 2, 8],
		[-4, -4, 5, 1.6],
		[-6, -3, 2, 2.7],
		[4, 4, 6, 1.6],
		[2, 1, 1.6, 4],
		[4, 0, 6, 1.6],
		[6, -4, 1.6, 4],
		[4, -4, 6, 1.6],
	])
		box(x, inset + 13, crown + 5 + y, w, 1, h, lamp(0xffebc7));
	post(0, inset, pin + 2, 5.5, crown - pin - 5, nickel);
	post(0, inset, pin, 10, 3, iron);
	ring(0, inset, pin + 3, 9, 1.4, edge);
	for (const sign of [-1, 1]) {
		box(sign * 10, inset, pin - 6, 3, 8, 10, iron);
		box(sign * 10, inset + 4, pin - 5, 3, 1, 7, signal);
	}
}

export function pressFrame(pose) {
	return releaseFrame((m) => tooling(m, pose), 160, 176, 80, 122, 6).data;
}
