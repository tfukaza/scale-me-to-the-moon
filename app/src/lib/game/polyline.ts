type PortSide = 'left' | 'right' | 'top' | 'bottom';

export interface Point {
	x: number;
	y: number;
}

/** World-pixel minimum length for the two end segments — see spec §2.4 "Minimum segment length". */
const DEFAULT_MIN_SEGMENT_LENGTH = 16;

/**
 * Compute an orthogonal (Manhattan-style) path between two ports per
 * spec §2.4 Geometry. Each end segment — the one touching `fp` or `tp`
 * — leaves in the direction implied by its side (so a `right`-side
 * port always emits a segment heading right first, even when the
 * partner sits to its left, which is the U-turn case).
 *
 * Dispatches into the simplest spec case the configuration allows:
 *
 *   1. Straight (1 segment) — opposing sides, partner on the matching
 *      side, perpendicular coords aligned.
 *   2. Z- or S-bend (3 segments) — parallel axes, both sides facing
 *      toward partner, single perpendicular run at the midpoint.
 *   3. L-shape (2 segments) — perpendicular axes, both sides facing
 *      toward partner.
 *   4. U-turn (3 segments) — at least one side faces away, but the
 *      `outA`/`outB` extensions happen to align on one axis.
 *   5. Compound (5 segments) — parallel-axis catch-all stair-step.
 *   - Mixed-axes detour (4 segments) — perpendicular axes with at
 *     least one direction facing away.
 *
 * Each clean shape falls through to its detour when the resulting end
 * segments would be shorter than `minSegmentLength` (spec §2.4
 * "Minimum segment length").
 */
export function computeSimplePath(
	fp: Point,
	fromSide: PortSide,
	tp: Point,
	toSide: PortSide,
	minSegmentLength: number = DEFAULT_MIN_SEGMENT_LENGTH,
): Point[] {
	// Case 1.
	if (isStraightPath(fp, fromSide, tp, toSide)) {
		return [fp, tp];
	}

	const fromH = fromSide === 'left' || fromSide === 'right';
	const toH = toSide === 'left' || toSide === 'right';
	const fromToward = pointsTowardPort(fp, fromSide, tp);
	const toToward = pointsTowardPort(tp, toSide, fp);

	// Mixed axes.
	if (fromH !== toH) {
		if (fromToward && toToward) {
			const corner = fromH
				? { x: tp.x, y: fp.y }
				: { x: fp.x, y: tp.y };
			const seg1 = fromH ? Math.abs(corner.x - fp.x) : Math.abs(corner.y - fp.y);
			const seg2 = fromH ? Math.abs(tp.y - corner.y) : Math.abs(tp.x - corner.x);
			if (seg1 >= minSegmentLength && seg2 >= minSegmentLength) {
				return [fp, corner, tp];
			}
		}
		return mixedAxesDetour(fp, fromSide, tp, toSide, minSegmentLength);
	}

	// Parallel axes.
	if (fromToward && toToward) {
		const z = tryZBend(fp, tp, fromH, minSegmentLength);
		if (z) return z;
	}
	return parallelAxesDetour(fp, fromSide, tp, toSide, minSegmentLength);
}

/** Opposite-side pair, perpendicular coords aligned, partner on the matching side. */
function isStraightPath(
	fp: Point, fromSide: PortSide,
	tp: Point, toSide: PortSide,
): boolean {
	const opposite =
		(fromSide === 'left' && toSide === 'right') ||
		(fromSide === 'right' && toSide === 'left') ||
		(fromSide === 'top' && toSide === 'bottom') ||
		(fromSide === 'bottom' && toSide === 'top');
	if (!opposite) return false;
	const fromH = fromSide === 'left' || fromSide === 'right';
	if (fromH) {
		if (fp.y !== tp.y) return false;
		return (fromSide === 'right' && tp.x > fp.x) || (fromSide === 'left' && tp.x < fp.x);
	}
	if (fp.x !== tp.x) return false;
	return (fromSide === 'bottom' && tp.y > fp.y) || (fromSide === 'top' && tp.y < fp.y);
}

/** Does `side` from `self` point into the half-plane that contains `partner`? Strict — perpendicular partners count as NOT toward. */
function pointsTowardPort(self: Point, side: PortSide, partner: Point): boolean {
	switch (side) {
		case 'right':  return partner.x > self.x;
		case 'left':   return partner.x < self.x;
		case 'bottom': return partner.y > self.y;
		case 'top':    return partner.y < self.y;
	}
}

function stepBySide(p: Point, side: PortSide, len: number): Point {
	switch (side) {
		case 'left':   return { x: p.x - len, y: p.y };
		case 'right':  return { x: p.x + len, y: p.y };
		case 'top':    return { x: p.x, y: p.y - len };
		case 'bottom': return { x: p.x, y: p.y + len };
	}
}

function tryZBend(fp: Point, tp: Point, parallelIsH: boolean, L: number): Point[] | null {
	if (parallelIsH) {
		const midX = (fp.x + tp.x) / 2;
		if (Math.abs(midX - fp.x) >= L && Math.abs(tp.x - midX) >= L) {
			return [fp, { x: midX, y: fp.y }, { x: midX, y: tp.y }, tp];
		}
		return null;
	}
	const midY = (fp.y + tp.y) / 2;
	if (Math.abs(midY - fp.y) >= L && Math.abs(tp.y - midY) >= L) {
		return [fp, { x: fp.x, y: midY }, { x: tp.x, y: midY }, tp];
	}
	return null;
}

function parallelAxesDetour(
	fp: Point, fromSide: PortSide,
	tp: Point, toSide: PortSide,
	L: number,
): Point[] {
	const outA = stepBySide(fp, fromSide, L);
	const outB = stepBySide(tp, toSide, L);
	const fromH = fromSide === 'left' || fromSide === 'right';
	if (fromH) {
		if (outA.x === outB.x) {
			return collapseDuplicates([fp, outA, outB, tp]);
		}
		const midY = (outA.y + outB.y) / 2;
		return collapseDuplicates([
			fp, outA,
			{ x: outA.x, y: midY },
			{ x: outB.x, y: midY },
			outB, tp,
		]);
	}
	if (outA.y === outB.y) {
		return collapseDuplicates([fp, outA, outB, tp]);
	}
	const midX = (outA.x + outB.x) / 2;
	return collapseDuplicates([
		fp, outA,
		{ x: midX, y: outA.y },
		{ x: midX, y: outB.y },
		outB, tp,
	]);
}

function mixedAxesDetour(
	fp: Point, fromSide: PortSide,
	tp: Point, toSide: PortSide,
	L: number,
): Point[] {
	const outA = stepBySide(fp, fromSide, L);
	const outB = stepBySide(tp, toSide, L);
	const fromH = fromSide === 'left' || fromSide === 'right';
	const corner = fromH ? { x: outA.x, y: outB.y } : { x: outB.x, y: outA.y };
	return collapseDuplicates([fp, outA, corner, outB, tp]);
}

function collapseDuplicates(points: Point[]): Point[] {
	if (points.length < 2) return points;
	const out: Point[] = [points[0]];
	for (let i = 1; i < points.length; i++) {
		const prev = out[out.length - 1];
		if (points[i].x !== prev.x || points[i].y !== prev.y) out.push(points[i]);
	}
	return out;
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
