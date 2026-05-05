import type { Graphics } from 'pixi.js';
import { computeSimplePath, type Point } from '../../game/polyline';
import type { PortSide } from '../../game/grid';

/**
 * Endpoint of a Connection. Shape mirrors `PortInfo` from grid.ts so
 * port resolution feeds in directly.
 */
export interface ConnectionEnd {
	x: number;
	y: number;
	side: PortSide;
}

/** Centerline points for an orthogonal (Manhattan) connection. */
export function orthogonalPath(from: ConnectionEnd, to: ConnectionEnd): Point[] {
	// computeSimplePath returns the from/to objects unmodified at the
	// endpoints, which would carry their `side` field through the path.
	// Strip down to plain {x, y} so all path entries are uniform.
	return computeSimplePath(from, from.side, to, to.side).map((p) => ({ x: p.x, y: p.y }));
}

/** Centerline points for a straight (single-segment) connection. */
export function straightPath(from: ConnectionEnd, to: ConnectionEnd): Point[] {
	return [
		{ x: from.x, y: from.y },
		{ x: to.x, y: to.y },
	];
}

/**
 * Sampled points along a cubic bezier connecting from→to. Control points
 * are derived from each end's `side` so the curve leaves/enters
 * perpendicular to its node edge — the standard "pretty wire" look.
 */
export function bezierPath(
	from: ConnectionEnd,
	to: ConnectionEnd,
	samples: number = 24,
): Point[] {
	const dist = Math.hypot(to.x - from.x, to.y - from.y);
	const pull = Math.max(40, dist * 0.4);
	const c1 = controlPointAt(from, pull);
	const c2 = controlPointAt(to, pull);
	const result: Point[] = [];
	for (let i = 0; i <= samples; i++) {
		const t = i / samples;
		result.push(cubicBezierAt(from, c1, c2, to, t));
	}
	return result;
}

/** Cubic bezier evaluation. */
export function cubicBezierAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
	const u = 1 - t;
	const uu = u * u;
	const uuu = uu * u;
	const tt = t * t;
	const ttt = tt * t;
	return {
		x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
		y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
	};
}

function controlPointAt(end: ConnectionEnd, pull: number): Point {
	switch (end.side) {
		case 'left':   return { x: end.x - pull, y: end.y };
		case 'right':  return { x: end.x + pull, y: end.y };
		case 'top':    return { x: end.x, y: end.y - pull };
		case 'bottom': return { x: end.x, y: end.y + pull };
	}
}

/**
 * Stroke a polyline with rounded corners at every interior turn.
 * The radius is clamped to half the shortest adjacent segment so
 * corners can never overlap. Caller must call graphics.stroke() after.
 */
export function drawRoundedPath(g: Graphics, points: Point[], cornerRadius: number): void {
	if (points.length < 2) return;
	if (points.length === 2 || cornerRadius <= 0) {
		g.moveTo(points[0].x, points[0].y);
		for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
		return;
	}
	g.moveTo(points[0].x, points[0].y);
	for (let i = 1; i < points.length - 1; i++) {
		const prev = points[i - 1];
		const cur = points[i];
		const next = points[i + 1];
		const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
		const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
		const r = Math.min(cornerRadius, inLen / 2, outLen / 2);
		if (r <= 0.001 || inLen === 0 || outLen === 0) {
			g.lineTo(cur.x, cur.y);
			continue;
		}
		const inDx = (cur.x - prev.x) / inLen;
		const inDy = (cur.y - prev.y) / inLen;
		const outDx = (next.x - cur.x) / outLen;
		const outDy = (next.y - cur.y) / outLen;
		g.lineTo(cur.x - r * inDx, cur.y - r * inDy);
		g.arcTo(cur.x, cur.y, cur.x + r * outDx, cur.y + r * outDy, r);
	}
	const last = points[points.length - 1];
	g.lineTo(last.x, last.y);
}

/**
 * Stroke a polyline as a dashed line. Corner rounding is skipped for
 * dashed paths — dashes don't round visibly anyway.
 */
export function drawDashedPath(
	g: Graphics,
	points: Point[],
	dashLen: number,
	gapLen: number,
): void {
	if (points.length < 2) return;
	for (let i = 1; i < points.length; i++) {
		drawDashedSegment(g, points[i - 1], points[i], dashLen, gapLen);
	}
}

function drawDashedSegment(
	g: Graphics,
	a: Point,
	b: Point,
	dashLen: number,
	gapLen: number,
): void {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const len = Math.hypot(dx, dy);
	if (len === 0) return;
	const ux = dx / len;
	const uy = dy / len;
	let pos = 0;
	while (pos < len) {
		const start = pos;
		const end = Math.min(pos + dashLen, len);
		g.moveTo(a.x + start * ux, a.y + start * uy);
		g.lineTo(a.x + end * ux, a.y + end * uy);
		pos += dashLen + gapLen;
	}
}

/**
 * Append a triangular arrowhead at `tip` pointing along (dirX, dirY).
 * Caller must call graphics.fill() after to render the triangle.
 */
export function drawArrowhead(
	g: Graphics,
	tip: Point,
	dirX: number,
	dirY: number,
	size: number,
): void {
	const len = Math.hypot(dirX, dirY) || 1;
	const ux = dirX / len;
	const uy = dirY / len;
	const px = -uy;
	const py = ux;
	const baseX = tip.x - size * ux;
	const baseY = tip.y - size * uy;
	const halfW = size * 0.5;
	g.moveTo(tip.x, tip.y);
	g.lineTo(baseX + halfW * px, baseY + halfW * py);
	g.lineTo(baseX - halfW * px, baseY - halfW * py);
	g.lineTo(tip.x, tip.y);
}
