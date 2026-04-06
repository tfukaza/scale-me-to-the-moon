import type { PortSide } from './grid';

export interface Point {
	x: number;
	y: number;
}

/**
 * Compute an orthogonal (Manhattan-style) path between two ports.
 * Never produces diagonal segments — always axis-aligned L or Z shapes.
 */
export function computeSimplePath(
	fp: Point,
	fromSide: PortSide,
	tp: Point,
	toSide: PortSide,
): Point[] {
	const fromH = fromSide === 'left' || fromSide === 'right';
	const toH = toSide === 'left' || toSide === 'right';

	if (fromH && toH) {
		// Both horizontal sides (e.g., right → left)
		if (fp.y === tp.y) {
			// Same Y — straight horizontal line
			return [fp, tp];
		}
		// Different Y — Z-shape through midpoint X
		const midX = Math.round((fp.x + tp.x) / 2);
		return [fp, { x: midX, y: fp.y }, { x: midX, y: tp.y }, tp];
	}

	if (!fromH && !toH) {
		// Both vertical sides (e.g., bottom → top)
		if (fp.x === tp.x) {
			// Same X — straight vertical line
			return [fp, tp];
		}
		// Different X — Z-shape through midpoint Y
		const midY = Math.round((fp.y + tp.y) / 2);
		return [fp, { x: fp.x, y: midY }, { x: tp.x, y: midY }, tp];
	}

	if (fromH && !toH) {
		// Horizontal exit → vertical entry (e.g., right → top)
		// L-shape: go horizontal to align with dest X, then vertical
		return [fp, { x: tp.x, y: fp.y }, tp];
	}

	// Vertical exit → horizontal entry (e.g., bottom → left)
	// L-shape: go vertical to align with dest Y, then horizontal
	return [fp, { x: fp.x, y: tp.y }, tp];
}

/** Total length of a polyline (sum of Manhattan segment lengths). */
export function polylineLength(points: Point[]): number {
	let len = 0;
	for (let i = 1; i < points.length; i++) {
		len += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
	}
	return len;
}

/** Interpolate a point at fraction t ∈ [0,1] along a polyline. */
export function interpolatePolyline(points: Point[], t: number): Point {
	if (points.length < 2) return points[0] ?? { x: 0, y: 0 };
	if (t <= 0) return points[0];
	if (t >= 1) return points[points.length - 1];

	const totalLen = polylineLength(points);
	if (totalLen === 0) return points[0];

	let target = t * totalLen;
	for (let i = 1; i < points.length; i++) {
		const segLen = Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
		if (segLen === 0) continue;
		if (target <= segLen) {
			const frac = target / segLen;
			return {
				x: points[i - 1].x + (points[i].x - points[i - 1].x) * frac,
				y: points[i - 1].y + (points[i].y - points[i - 1].y) * frac,
			};
		}
		target -= segLen;
	}
	return points[points.length - 1];
}

/**
 * Compute the perpendicular offset (dx, dy) for a segment direction.
 * Positive offset = left of travel direction.
 */
export function segmentOffset(a: Point, b: Point, offset: number): { ox: number; oy: number } {
	const dx = b.x - a.x;
	const dy = b.y - a.y;

	if (Math.abs(dx) > Math.abs(dy)) {
		// Horizontal segment
		return dx > 0
			? { ox: 0, oy: -offset }   // going right → offset up
			: { ox: 0, oy: offset };    // going left → offset down
	} else {
		// Vertical segment
		return dy > 0
			? { ox: offset, oy: 0 }    // going down → offset right
			: { ox: -offset, oy: 0 };   // going up → offset left
	}
}

/**
 * Offset a polyline with proper corner expansion.
 * Each interior corner produces TWO points (entry + exit) so packets
 * interpolate through the corner correctly.
 * For drawing, use drawOffsetPolyline in the renderer which uses arcTo.
 */
export function offsetPolyline(points: Point[], offset: number): Point[] {
	if (points.length < 2) return [...points];

	const result: Point[] = [];

	for (let i = 0; i < points.length; i++) {
		if (i === 0) {
			// First point: offset based on outgoing segment
			const off = segmentOffset(points[0], points[1], offset);
			result.push({ x: points[0].x + off.ox, y: points[0].y + off.oy });
		} else if (i === points.length - 1) {
			// Last point: offset based on incoming segment
			const off = segmentOffset(points[i - 1], points[i], offset);
			result.push({ x: points[i].x + off.ox, y: points[i].y + off.oy });
		} else {
			// Interior corner — detect inner vs outer using cross product
			const inOff = segmentOffset(points[i - 1], points[i], offset);
			const outOff = segmentOffset(points[i], points[i + 1], offset);

			const inDx = points[i].x - points[i - 1].x;
			const inDy = points[i].y - points[i - 1].y;
			const outDx = points[i + 1].x - points[i].x;
			const outDy = points[i + 1].y - points[i].y;
			const cross = inDx * outDy - inDy * outDx;

			if (cross * offset > 0) {
				// Outer corner: entry + exit (two points to approximate the arc)
				result.push({ x: points[i].x + inOff.ox, y: points[i].y + inOff.oy });
				result.push({ x: points[i].x + outOff.ox, y: points[i].y + outOff.oy });
			} else {
				// Inner corner: single sharp point
				result.push({
					x: points[i].x + inOff.ox + outOff.ox,
					y: points[i].y + inOff.oy + outOff.oy,
				});
			}
		}
	}

	return result;
}
