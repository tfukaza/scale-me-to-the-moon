import * as T from 'three';
import { releaseFrame } from './models.js';
import { nodeRack } from './guestbook.js';
import { nodePitch } from './infrastructure.js';
import { iron, dark, pewter, nickel, lamp } from './mechanics.js';

const pine = 0x235a44,
	jade = 0x479561,
	leaf = 0x75ce82,
	brass = 0xe39b52;
const blue = lamp(0x45d7ff),
	core = lamp(0xd6ffff);
const roof = 12 + nodePitch;
const bed = roof + 10,
	inset = 7,
	span = 16;
const reach = 38,
	lens = bed + 1 + reach;
const tilt = Math.asin(14 / 24);
// Cargo on both wells uses the same upright projection as the launch deck.
export const mounts = [span, Math.round(inset * Math.sin(tilt) - bed * Math.cos(tilt))];

// Local X follows the carriage across the diagonal of the hexagonal rack.
const up = new T.Vector3(0, 1, 0);
function rail(mesh) {
	mesh.position.applyAxisAngle(up, Math.PI / 4);
	mesh.rotateOnWorldAxis(up, Math.PI / 4);
	return mesh;
}

function replicator(m, phase) {
	nodeRack(m, 1);
	const box = (...args) => rail(m.box(...args));
	const post = (...args) => rail(m.post(...args));
	const ring = (x, z, y, r, wire, color) => {
		const rim = m.ring(x, z, y, r, wire, color.isMaterial ? nickel : color);
		if (color.isMaterial) rim.material = color;
		return rail(rim);
	};
	const on = phase >= 0;

	m.hex(0, 0, roof, 35, 2, pine);
	m.hex(0, 0, roof + 2, 35, 3, jade);
	m.hex(0, 0, roof + 5, 34, 1, leaf);
	m.hex(0, 0, roof + 6, 32, 1, dark);
	for (const side of [-1, 1]) {
		const u = side * span;
		post(u, inset, bed - 4, 15, 3, pewter);
		post(u, inset, bed - 1, 14, 1.2, iron);
		post(u, inset, bed, 10, 1, dark);
		ring(u, inset, bed + 0.2, 12.5, 1.1, side < 0 ? brass : on ? blue : nickel);
		if (side < 0) {
			for (const jaw of [-1, 1]) {
				box(u + jaw * 10, inset + 6, bed, 4, 4, 3, brass);
				box(u + jaw * 10, inset + 6, bed + 3, 2, 3, 1, nickel);
			}
		}
		// The two cast shoulders carry a pair of uninterrupted guide rods.
		const x = side * 26;
		box(x, -12, roof + 4, 10, 12, 11, pine);
		box(x, -12, bed, 7, 8, reach + 6, iron);
		box(x, -8, bed, 4, 1, reach + 2, nickel);
		for (const y of [bed, lens - 2]) {
			box(x, -12, y, 10, 10, 10, jade);
			box(x, -12, y + 10, 10, 10, 1, leaf);
			box(x, -6.9, y + 3, 6, 1, 4, pine);
			box(x, -6.2, y + 4, 4, 1, 2, on ? blue : nickel);
		}
	}
	for (const y of [lens, lens + 6]) {
		box(0, -12, y, 44, 3, 3, iron);
		box(0, -11, y + 1.6, 44, 2, 1.4, nickel);
	}

	// Pick up the pattern at the left stop, traverse, expose the rising copy.
	const x = [-span, -span, -6, 10, span, span, span][phase + 1];
	box(x, -12, lens - 2, 11, 9, 13, pine);
	box(x, -4, lens + 6, 10, 23, 5, jade);
	box(x, -4, lens + 11, 7, 22, 1, leaf);
	post(x, inset, lens + 4, 10, 6, jade);
	post(x, inset, lens + 10, 9, 1, leaf);
	post(x, inset, lens + 11, 7, 2, pine);
	post(x, inset, lens + 13, 4, 1, nickel);
	// A small enamel JS badge on the moving optical housing.
	box(x, inset + 8, lens + 6, 18, 4, 12, pine);
	box(x, inset + 10, lens + 7, 16, 1, 10, jade);
	for (const [u, v, w, h] of [
		[-2, 9, 1.6, 7],
		[-4, 8, 5, 1.6],
		[-6, 9, 1.6, 2.5],
		[4, 15, 5.8, 1.5],
		[2, 12, 1.6, 3.5],
		[4, 11.5, 5.5, 1.5],
		[6, 8, 1.6, 4],
		[4, 8, 5.8, 1.5],
	])
		box(x + u, inset + 10.8, lens + v, w, 0.9, h, lamp(0xffebc7));
	post(x, inset, lens, 7, 4, dark);
	ring(x, inset, lens + 3, 8, 1.4, nickel);
	ring(x, inset, lens, 6, 1.3, on ? core : brass);
	if (on) {
		const flare = [10, 6, 6, 11, 13, 12][phase];
		const beam = new T.MeshBasicMaterial({ color: 0x28caff, transparent: true, opacity: 0.42, depthWrite: false });
		rail(m.part(new T.CylinderGeometry(5, flare, reach, 32), x, inset, bed + 1 + reach / 2, beam)).castShadow =
			false;
		box(x, inset, bed + 1, 2, 1, reach, core).castShadow = false;
		for (const k of [-1, 1]) {
			const ray = box(x + (k * (5 + flare)) / 2, inset, bed + 1, 1.4, 1, Math.hypot(reach, flare - 5), blue);
			ray.rotation.z = k * Math.atan((flare - 5) / reach);
			ray.castShadow = false;
		}
	}
}

export function replicatorFrame(phase) {
	return releaseFrame((m) => replicator(m, phase), 160, 176, 80, 122, 6).data;
}
