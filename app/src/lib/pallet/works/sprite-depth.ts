import type { Point } from '../../game/polyline';
import type { WorldPoint } from './workshop-camera';

/** Width and depth are centered on the two deck axes, height rises from the
 * contact plane in native pixels. An upright with no known roof can extend
 * above any neighbor. Set height to zero for a flat piece. */
export interface Footprint {
	readonly width: number;
	readonly depth: number;
	readonly height?: number;
}

export interface WorldSprite {
	/** Stable within this group, independent of insertion order. */
	readonly id: number;
	readonly at: WorldPoint;
	readonly footprint: Footprint;
	/** Native displacement from the projected foot to the art's registration. */
	readonly pivot?: Point;
}

// A ray toward the camera moves by (t, t, rise * t) in world space.
// Intersect the three intervals of t that put a point on A inside B.
// All positive means B covers A. A gap means no shared ray. Interlocking
// volumes need separate pieces (e.g. the two sides of a chamber lip).
function occlusion(a: WorldSprite, b: WorldSprite, rise: number) {
	const u = b.at.u - a.at.u, v = b.at.v - a.at.v, z = b.at.z - a.at.z;
	const du = (a.footprint.width + b.footprint.width) / 2;
	const dv = (a.footprint.depth + b.footprint.depth) / 2;
	const near = Math.max(u - du, v - dv, (z - (a.footprint.height ?? Infinity)) / rise);
	const far = Math.min(u + du, v + dv, (z + (b.footprint.height ?? Infinity)) / rise);
	if (near > far) return 0;
	if (near >= 0 && far > 0) return 1;
	if (far <= 0 && near < 0) return -1;
	return 0;
}

/** Resolve the partial order once when the layout changes. Comparing pairs
 * in a JS sort alone cannot preserve a chain of occlusions across a gap. */
export function backToFront<T extends WorldSprite>(sprites: readonly T[], rise: number) {
	const sorted = [...sprites].sort((a, b) =>
		(a.at.u + a.at.v) - (b.at.u + b.at.v) || a.at.z - b.at.z || a.at.u - b.at.u || a.id - b.id);
	const count = sorted.length;
	if (count < 2) return sorted;
	const before = new Int32Array(count);
	const after = Array.from({ length: count }, (): number[] => []);
	let reordered = false;
	for (let i = 0; i < count; i++) {
		for (let j = i + 1; j < count; j++) {
			const side = occlusion(sorted[i], sorted[j], rise);
			if (!side) continue;
			const back = side > 0 ? i : j;
			const front = side > 0 ? j : i;
			after[back].push(front);
			before[front]++;
			if (back > front) reordered = true;
		}
	}
	if (!reordered) return sorted;
	const ordered: T[] = [];
	while (ordered.length < count) {
		// A cycle has no single correct painter order. Break it at the
		// first remaining stable key so rewind and resubmission still agree.
		let i = before.indexOf(0);
		if (i < 0) i = before.findIndex((degree) => degree > 0);
		before[i] = -1;
		ordered.push(sorted[i]);
		for (const next of after[i]) if (before[next] > 0) before[next]--;
	}
	return ordered;
}
