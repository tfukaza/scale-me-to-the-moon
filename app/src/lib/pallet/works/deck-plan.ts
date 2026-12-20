import type { Point } from '../../game/polyline';
import { halfTile, type Foundation, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';

/** Union the mounting pads and cable aisles on the whole-tile lattice. A
 * row can contain several separate bays with open space between them. */
export function planDeck(camera: WorkshopCamera, bases: readonly Foundation[], runs: readonly Point[][], width: number, dock?: number) {
	const rows = new Map<number, Set<number>>();
	const stride = 2 * halfTile.x;
	const edge = stride + 2;
	function lay(u0: number, v0: number, u1: number, v1: number, required: boolean) {
		// An inverse projection can leave a whole-tile edge a fraction
		// above or below its integer coordinate.
		const epsilon = 1e-8;
		const first = Math.floor(u0 + epsilon), last = Math.ceil(u1 - epsilon);
		const back = Math.floor(v0 + epsilon), front = Math.ceil(v1 - epsilon);
		for (let u = first; u < last; u++) {
			let start = back, end = front;
			// End spare steel on a whole seam at the edge of the field.
			// Equipment and cable supports keep their full footprint.
			if (!required) {
				const x = camera.pixel({ u, v: 0, z: 0 }).x;
				start = Math.max(start, Math.ceil((x - width + edge) / stride));
				end = Math.min(end, Math.floor((x - edge) / stride) + 1);
			}
			if (start >= end) continue;
			let tiles = rows.get(u);
			if (!tiles) rows.set(u, (tiles = new Set<number>()));
			for (let v = start; v < end; v++) tiles.add(v);
		}
	}
	for (const base of bases) {
		const { u, v, tiles, depth = tiles } = base;
		const a = tiles / 2, b = depth / 2;
		lay(u - a, v - b, u + a, v + b, true);
		// Keep the edge flush beneath the crane beam and the open program. A
		// base that asks for a margin, such as a sized server platform, gets one.
		const { x } = camera.pixel(base);
		if ((base.depth === undefined || base.margin) && base.pad !== dock && Math.min(x, width - x) >= (Math.max(tiles, depth) + 2) * stride)
			lay(u - a - 1, v - b - 1, u + a + 1, v + b + 1, false);
	}
	function bridge(a: WorldPoint, b: WorldPoint) {
		const ax = camera.pixel(a).x, bx = camera.pixel(b).x;
		const clearance = Math.min(ax, bx, width - ax, width - bx);
		const u0 = Math.min(a.u, b.u), v0 = Math.min(a.v, b.v);
		const u1 = Math.max(a.u, b.u), v1 = Math.max(a.v, b.v);
		lay(u0 - 0.25, v0 - 0.25, u1 + 0.25, v1 + 0.25, true);
		if (clearance >= 6 * halfTile.x) lay(u0 - 0.75, v0 - 0.75, u1 + 0.75, v1 + 0.75, false);
	}
	for (const run of runs) {
		let last: WorldPoint | undefined;
		for (const point of run) {
			const next = camera.onPlane(point, 0);
			if (last) bridge(last, next);
			last = next;
		}
	}
	return rows;
}
