// Fittings shared by the switching, measuring and communications trades.
// As elsewhere in the workshop, front is +Z and elevation is the last coordinate.
import * as T from 'three';
import { dark, iron, pewter, nickel, lamp, panel, tau } from './mechanics.js';

export const paper = 0xe6e8d8;
export const copper = 0xb07a56;
export const glaze = 0x528ba1;
export const deep = 0x234d6b;
export const air = 0x96dae0;

export function polygon(points) {
	return new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
}

export function corners(n, r, angle = Math.PI / 2) {
	return Array.from({ length: n }, (_, i) => [
		r * Math.cos(angle + (i * tau) / n),
		r * Math.sin(angle + (i * tau) / n),
	]);
}

// The main service hatch is held by four captive bolts. Under stress, the
// cover walks out on those same bolts, exposing the dark cutout behind it.
export function hatch(m, drive, x, z, h, width, height, color, side = false) {
	const { block, profile, shaft, smallScrew } = m;
	const gap = drive.gap;
	const at = (u, v) => (side ? [x + v, z - u] : [x + u, z + v]);
	const cut = panel(0, 0, width, height, 1.8);
	const n = Math.min(4, Math.floor((height - 3) / 3.7));
	for (let i = 0; i < n; i++) cut.holes.push(panel(0, (i - (n - 1) / 2) * 3.7, width - 10, 2.2, 0.6));
	profile(panel(0, 0, width + 0.9, height + 0.9, 2), x, z, h, 0.55, dark, side);
	profile(cut, ...at(0, 0.62 + gap), h, 0.78, color, side);
	for (let i = 0; i < n; i++) {
		const lip = block(...at(0, 1.6 + gap), h + (i - (n - 1) / 2) * 3.7 + 0.47,
			side ? 1.1 : width - 9.4, side ? width - 9.4 : 1.1, 0.83, color);
		if (side) lip.rotation.z = -0.5;
		else lip.rotation.x = 0.5;
	}
	for (const u of [-1, 1]) for (const v of [-1, 1]) {
		const b = u * (width / 2 - 2.2), y = h + v * (height / 2 - 2.2);
		if (gap) shaft(...at(b, gap / 2 + 0.6), y, 0.6, gap, nickel, side);
		smallScrew(...at(b, 1.6 + gap), y, side);
	}
}

// A through-cut front plate exposes the rack drive. Most of each wheel is
// deliberately buried behind the frame. The other face is the motor door.
export function gearbox(m, drive, color, roof = 30, depth = 54) {
	const { block, casting, profile, smallScrew, wheel } = m;
	const h = roof - 12, front = depth / 2, y = roof - h / 2;
	casting(-30, -front, 12, 60, h, depth - 6, 3.5, color);
	block(0, front - 5.8, 13, 56, 0.5, h - 2, dark);
	wheel(13, front - 4, y, 7, 14, pewter, drive.turn);
	wheel(2.8, front - 4, y, 4, 8, copper, -drive.turn * 14 / 8);
	const cover = panel(0, 0, 60, h, 3.5);
	cover.holes.push(panel(10, 0, 26, Math.min(13, h - 6), 3));
	profile(cover, 0, front - 5.6, y, 5.7, color);
	for (const x of [-26, 26]) for (const j of [-1, 1]) smallScrew(x, front + 0.35, y + j * (h / 2 - 4));
	block(-14, front + 0.2, y - 1.7, 14, 0.6, 3.4, iron);
	for (let i = 0; i < 3; i++)
		m.box(-18 + 4 * i, front + 0.6, y - 0.82, 2.8, 0.4, 1.7,
			drive.active && i === drive.slot ? lamp(air) : iron);
	hatch(m, drive, 30.1, 0, y, depth * 0.63, h - 3, color, true);
}

// Clear central bore, rolled lip and internal baffle. The returned point
// is the mouth of the vent in model space for the shared smoke layer.
export function vent(m, x, z, y, length, color = pewter) {
	const top = y + length;
	m.post(x, z, y, 4.6, 1.6, iron);
	m.post(x, z, y + 1, 3.25, length - 1, color);
	m.ring(x, z, top - 1.9, 3.25, 0.45, iron);
	m.ring(x, z, top, 3.25, 0.72, nickel);
	m.post(x, z, top, 2.78, 0.18, dark);
	return [x, z, top + 0.4];
}

export function networkDrive({ state, phase, frame, stroke, idle, shake }) {
	const active = state !== 'idle';
	const over = state === 'overload';
	return {
		active,
		gap: over ? 2.25 + shake * 1.7 : 0,
		turn: phase * tau * (active ? 3 / 14 : 1 / 14) + shake * 0.23,
		sweep: (active ? 1 : 0.14) * Math.sin(phase * tau - tau / 6) + shake * 0.13,
		lift: stroke + idle * 0.17 + shake * 0.095,
		shake, frame, slot: Math.floor(frame / 2),
	};
}
