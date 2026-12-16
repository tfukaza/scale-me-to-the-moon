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
// Horizontal half gap, tank lift, vertical ram clearance (projected pixels).
export const stops = [
	[17, 0, 49],
	[11, 16, 49],
	[0, 0, 46],
	[0, 0, 40],
	[0, 0, 33],
	[0, 0, 32],
	[10, 18, 44],
	[11, 12, 39],
	[15, 5, 44],
	[17, 0, 49],
];
const axis = new T.Vector3(0, 1, 0);
function front(mesh) {
	mesh.position.applyAxisAngle(axis, Math.PI / 4);
	mesh.rotateOnWorldAxis(axis, Math.PI / 4);
	return mesh;
}

function tooling(m, index, [gap, lift, stroke], accessory) {
	nodeRack(m, 1);
	const pin = bed + stroke * pixel;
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
		if (!gap && sign < 0) continue;
		const dx = sign * gap,
			rise = sign < 0 ? lift * pixel : 0;
		post(dx, inset, bed - 3, gap ? 10 : 13, 3, iron);
		if (rise) post(dx, inset, bed, 4, rise, nickel);
		post(dx, inset, bed + rise, 9, 1, dark);
		ring(dx, inset, bed + rise, gap ? 9 : 11, 1, gap ? nickel : edge);
	}
	accessory?.({ bed, inset, pixel, box, post, ring });

	// A failed fit trips a sprung stop between the two ways. Leave it
	// latched after the carriers separate so both keys remain inspectable.
	if (index >= 6) {
		const height = [7, 23, 20, 18][index - 6];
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

export function pressFrame(index, stop = stops[index], accessory) {
	return releaseFrame((m) => tooling(m, index, stop, accessory), 160, 176, 80, 122, 6).data;
}
