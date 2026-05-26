/**
 * Pure geometry for points on (or being projected onto) the perimeter of
 * an axis-aligned rectangle centered on the origin.
 *
 * Used by PerimeterMount (a NodeVisual pinned to a container's edge) and
 * by anything that routes a Connection from a perimeter point inward —
 * e.g. the boundary-adapter → inner-adapter stub in the GameRenderer.
 *
 * Rectangle convention: spans `[-hw, hw] × [-hh, hh]` so the origin sits
 * at the centre and the perimeter wraps the four cardinal sides. This
 * matches Pixi container nodes whose body is drawn at `(-hw, -hh)`.
 */

export type PerimeterSide = 'left' | 'right' | 'top' | 'bottom';

export interface PerimeterRect {
	/** Half-width — rectangle spans `[-hw, hw]`. */
	hw: number;
	/** Half-height — rectangle spans `[-hh, hh]`. */
	hh: number;
}

export interface PerimeterPoint { x: number; y: number }

/**
 * Project an arbitrary point onto the closest edge of `rect`. The result
 * always lies exactly on the perimeter.
 *
 * Distances are measured from the *clamped* point so a click far outside
 * the rectangle still snaps to the nearest edge sensibly (the point is
 * pulled inside first, then projected to the closest of the four sides).
 */
export function projectOnPerimeter(p: PerimeterPoint, rect: PerimeterRect): PerimeterPoint {
	const cx = Math.max(-rect.hw, Math.min(rect.hw, p.x));
	const cy = Math.max(-rect.hh, Math.min(rect.hh, p.y));
	const distLeft = cx + rect.hw;
	const distRight = rect.hw - cx;
	const distTop = cy + rect.hh;
	const distBottom = rect.hh - cy;
	const m = Math.min(distLeft, distRight, distTop, distBottom);
	if (m === distLeft) return { x: -rect.hw, y: cy };
	if (m === distRight) return { x: rect.hw, y: cy };
	if (m === distTop) return { x: cx, y: -rect.hh };
	return { x: cx, y: rect.hh };
}

/**
 * Which side does this point sit on? Assumes `p` is on (or within
 * `epsilon` of) the perimeter — typically the output of
 * `projectOnPerimeter`.
 */
export function sideAtPoint(
	p: PerimeterPoint, rect: PerimeterRect, epsilon = 0.5,
): PerimeterSide {
	if (Math.abs(p.x + rect.hw) < epsilon) return 'left';
	if (Math.abs(p.x - rect.hw) < epsilon) return 'right';
	if (Math.abs(p.y + rect.hh) < epsilon) return 'top';
	return 'bottom';
}

/** `'left' ↔ 'right'`, `'top' ↔ 'bottom'`. */
export function oppositeSide(side: PerimeterSide): PerimeterSide {
	switch (side) {
		case 'left': return 'right';
		case 'right': return 'left';
		case 'top': return 'bottom';
		case 'bottom': return 'top';
	}
}

/**
 * Offset `p` by `inset` pixels toward the rectangle's interior. Used to
 * pull a Connection endpoint back from a perimeter point into the
 * adapter's circumference (e.g. `inset = ADAPTER_RADIUS`).
 */
export function insetTowardInterior(
	p: PerimeterPoint, side: PerimeterSide, inset: number,
): PerimeterPoint {
	switch (side) {
		case 'left': return { x: p.x + inset, y: p.y };
		case 'right': return { x: p.x - inset, y: p.y };
		case 'top': return { x: p.x, y: p.y + inset };
		case 'bottom': return { x: p.x, y: p.y - inset };
	}
}
