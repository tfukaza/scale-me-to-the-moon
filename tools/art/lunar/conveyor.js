// A half-tile repeat. Clip the painted chevrons at each end of the belt
// before projection, so the adjoining casting can continue the same print.
import { Shape, ShapeGeometry } from 'three';
import { lamp } from './mechanics.js';

export const repeat = 12 * Math.SQRT2;
export const safetyOrange = 0xf89035;
function clip(points, limit, sign) {
	const clipped = [];
	let a = points.at(-1);
	for (const b of points) {
		const inside = sign * (b[0] - limit) >= 0;
		if (inside !== (sign * (a[0] - limit) >= 0))
			clipped.push([limit, a[1] + (b[1] - a[1]) * (limit - a[0]) / (b[0] - a[0])]);
		if (inside) clipped.push(b);
		a = b;
	}
	return clipped;
}

// Local u follows the length of the tread, v crosses it. A reversible
// bed has no permanent direction. Its stencil appears on engagement.
export function conveyor(m, lo, hi, v, top, swap, direction, phase, route, roof = false) {
	const at = (u, across) => swap ? [across, u] : [u, across];
	m.block(...at((lo + hi) / 2, v), top - 2.8, ...at(hi - lo, repeat), 2.3, 0x101c28);
	// The orange guides belong to the frame. The treads and arrows run
	// between them, so belt direction is legible without moving the rim.
	if (roof) for (const side of [-1, 1])
		m.box(...at((lo + hi) / 2, v + side * 8.8), top - 0.55, ...at(hi - lo, 1.8), 0.75, lamp(safetyOrange));
	// Broad gunmetal links with rolled leading edges. Both the link joints and the enamel stencil travel with
	// `phase`, the share of one repeat the tread has run, or -1 for a tread standing still.
	const active = phase >= 0;
	const advance = direction * Math.max(0, phase);
	for (let i = Math.floor(lo / repeat) - 1; i <= Math.ceil(hi / repeat); i++) {
		const u = repeat * (i + advance);
		for (const offset of [0, repeat / 2]) {
			const a = Math.max(lo, u + offset + 0.75), b = Math.min(hi, u + offset + repeat / 2 - 0.75);
			if (b - a < 0.1) continue;
			m.block(...at((a + b) / 2, v), top - 0.5, ...at(b - a, repeat - 0.3), 0.32, roof ? 0x253640 : 0x414e58);
			if (!roof) for (const side of [-1, 1])
				m.block(...at((a + b) / 2, v + side * 7.5), top - 0.18, ...at(b - a, 1.6), 0.1, 0x677b7e);
		}
	}
	if (!direction || (!roof && !active && route === 'in' && hi - lo < 12)) return;
	// A short ivory stencil leaves the edges and link joints visible.
	// Routing is carried by the mechanism, never by a paint code.
	const color = roof ? (active ? 0xe0d8b6 : 0xc0bca4) : active ? 0xe1dfbe : route === 'in' ? 0x829396 : 0xaab6b2;
	const first = active ? Math.floor(lo / repeat) - 1 : 0;
	for (let i = first; i <= (active ? Math.ceil(hi / repeat) : 0); i++) {
		const center = active ? repeat * (i + 0.5 + advance) : (lo + hi) / 2;
		const u = center, weight = roof ? 1.15 : 1.35;
		const width = roof ? 3.9 : 4.7;
		for (const side of [-1, 1]) {
			const shape = new Shape();
			const arm = [[2 + weight, 0], [-2 + weight, width], [-2 - weight, width], [2 - weight, 0]]
				.map(([x, z]) => [u + x * direction, z * side]);
			const margin = active || hi - lo < 12 ? 0 : 1.3;
			const polygon = clip(clip(arm, lo + margin, 1), hi - margin, -1);
			if (polygon.length < 3) continue;
			for (const [k, [x, z]] of polygon.entries()) {
				const [a, b] = at(x, z + v);
				if (!k) shape.moveTo(a, -b);
				else shape.lineTo(a, -b);
			}
			shape.closePath();
			const stripe = m.part(new ShapeGeometry(shape), 0, 0, top, lamp(color));
			stripe.rotation.x = -Math.PI / 2;
			stripe.castShadow = false;
		}
	}
}
