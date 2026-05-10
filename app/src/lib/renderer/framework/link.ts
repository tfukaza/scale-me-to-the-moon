/**
 * Link — a visual line connecting two adapters (spec §2.4).
 *
 * The framework's only "wire" primitive. Links are bidirectional and
 * unowned: the two adapters are completely symmetric, neither is a
 * "start" or "end". The link's geometry is resolved every time
 * `recompute()` is called, which is cheap and idempotent.
 *
 * Geometry: orthogonal zigzag (default, spec §2.4) implemented via
 * `computeLinkPath` → `computeSimplePath`. `straight` (single segment,
 * direction-agnostic) and `bezier` (cubic curve sampled into a
 * polyline; control points pulled along each adapter's direction) are
 * additional modes consumers can pick when the spec's zigzag isn't
 * the right vibe — e.g. an animated agent → button line. The
 * minimum-segment-length only applies to orthogonal mode.
 *
 * Offset: a perpendicular shift in pixels, expressed as a clockwise
 * rotation from a chosen reference adapter's direction (spec
 * §2.4.Offset). Negative flips. Picking the other adapter as
 * reference flips the sign (the framework reconciles this
 * automatically). Currently only applied in orthogonal mode.
 *
 * Pair: when configured, the centerline is rendered as two parallel
 * lines offset perpendicularly by `±pair.offset`, used to depict
 * bidirectional traffic on a single wire. `pointAt(t, { direction })`
 * samples the forward or reverse lane.
 *
 * Arrow: optional triangular arrowhead at one or both adapters.
 *
 * Dash: when `style.dash` is set, the line strokes as alternating dash
 * and gap segments instead of solid.
 *
 * `pointAt(t)` returns the (x, y) world-coords of a point at fraction
 * `t ∈ [0, 1]` along the rendered path. `t = 0` defaults to the
 * `sampleFrom` adapter; the caller can pass `from: <other adapter>`
 * to flip the sampling convention. `centerlinePointAt(t)` always
 * samples the centerline (ignores `pair`).
 */

import { Container, Graphics } from 'pixi.js';
import { CanvasObject, type CanvasObjectConfig } from './object';
import { Adapter, type CardinalDirection } from './adapter';
import {
	computeSimplePath,
	interpolatePolyline,
	offsetPolyline,
	type Point,
} from '../../game/polyline';
import type { PortSide } from '../../game/grid';

export interface LinkStyle {
	color: number;
	width: number;
	alpha?: number;
	cornerRadius?: number;
	/** When set, the line strokes as alternating dash / gap (in world px). */
	dash?: { len: number; gap: number };
}

export type LinkGeometry = 'orthogonal' | 'straight' | 'bezier';

/**
 * Transient overlay stroked on top of the base style. Use for short
 * visual cues (e.g. flashing a wire when a packet crosses it) without
 * permanently changing the link's color/width — clear by passing
 * `null`. Cheap: re-strokes the existing geometry, no path recompute.
 */
export interface LinkHighlight {
	color: number;
	width: number;
	alpha?: number;
}

export interface LinkPair {
	/** Perpendicular distance from the centerline to each lane, in world px. */
	offset: number;
	/** Style for the reverse-direction lane. Defaults to the link's primary style. */
	reverseStyle?: LinkStyle;
}

export interface LinkArrow {
	at: 'start' | 'end' | 'both';
	size: number;
}

export interface LinkConfig extends CanvasObjectConfig {
	adapters: [Adapter, Adapter];
	style: LinkStyle;
	/** Default `'orthogonal'`. */
	geometry?: LinkGeometry;
	pair?: LinkPair;
	arrow?: LinkArrow;
	/** Number of polyline samples for `'bezier'` mode. Default 24. */
	bezierSamples?: number;
	/**
	 * Default `pointAt` orientation: which adapter is `t=0`. Defaults
	 * to `adapters[0]`. Either way the link's geometry is unchanged —
	 * this is purely a sampling convention.
	 */
	sampleFrom?: Adapter;
	/** World-pixel minimum length for the two end segments. Default 16. */
	minSegmentLength?: number;
	/** Opt-in flag for the framework's `LinkArranger` (spec §2.4 Auto-offset). */
	autoOffset?: boolean;
}

export const DEFAULT_MIN_SEGMENT_LENGTH = 16;
export const DEFAULT_CORNER_RADIUS = 6;
export const DEFAULT_BEZIER_SAMPLES = 24;

/** Sampling options for `Link.pointAt`. */
export interface PointAtOptions {
	/** Which adapter the sampling parameter `t = 0` refers to. */
	from?: Adapter;
	/**
	 * When `pair` is configured, sample the forward or reverse lane.
	 * Ignored when no pair is set. Defaults to `'forward'`.
	 */
	direction?: 'forward' | 'reverse';
}

export class Link extends CanvasObject {
	readonly adapters: readonly [Adapter, Adapter];
	private style: LinkStyle;
	private geometry: LinkGeometry;
	private pair?: LinkPair;
	private arrow?: LinkArrow;
	private bezierSamples: number;
	private graphics: Graphics;
	private centerPath: Point[] = [];
	private forwardPath: Point[] = [];
	private reversePath: Point[] = [];
	/**
	 * Per-reference-adapter offset in world pixels (clockwise positive).
	 * Storing per reference lets the consumer pick whichever end they
	 * find natural; the framework normalises on recompute.
	 */
	private offsetForAdapter: Map<Adapter, number> = new Map();
	private sampleFrom: Adapter;
	private minSegmentLength: number;
	/** Opt-in for the framework's `LinkArranger` (spec §2.4 Auto-offset). */
	autoOffset: boolean;
	private highlight: LinkHighlight | null = null;

	constructor(config: LinkConfig) {
		super(config);
		this.adapters = config.adapters;
		this.style = config.style;
		this.geometry = config.geometry ?? 'orthogonal';
		this.pair = config.pair;
		this.arrow = config.arrow;
		this.bezierSamples = config.bezierSamples ?? DEFAULT_BEZIER_SAMPLES;
		this.sampleFrom = config.sampleFrom ?? config.adapters[0];
		this.minSegmentLength = config.minSegmentLength ?? DEFAULT_MIN_SEGMENT_LENGTH;
		this.autoOffset = config.autoOffset ?? false;
		this.graphics = new Graphics();
		this.container.addChild(this.graphics);
	}

	/**
	 * Set the visual offset relative to a reference adapter. `px` is
	 * clockwise from the reference adapter's direction; negative flips.
	 * Picking the other adapter as reference inverts the sign — both
	 * expressions describe the same visual offset.
	 */
	setOffset(reference: Adapter, px: number): void {
		this.offsetForAdapter.set(reference, px);
	}

	clearOffset(): void {
		this.offsetForAdapter.clear();
	}

	/** Replace the link's primary style and redraw on the next `recompute()`. */
	setStyle(style: LinkStyle): void {
		this.style = style;
	}

	/**
	 * Apply a transient highlight overlay drawn on top of the base
	 * stroke (or clear it with `null`). Cheap: re-strokes the existing
	 * geometry without recomputing the path. The base style is
	 * preserved, so when the highlight clears the link returns to its
	 * original color/width.
	 */
	setHighlight(highlight: LinkHighlight | null): void {
		this.highlight = highlight;
		if (this.centerPath.length >= 2) this.draw();
	}

	/**
	 * Re-resolve adapter positions, recompute the path, redraw. Call
	 * this whenever an adapter (or its parent) may have moved. Cheap
	 * when nothing changed.
	 */
	recompute(): void {
		const [a, b] = this.adapters;
		const posA = a.worldPos();
		const posB = b.worldPos();
		if (!posA || !posB) {
			this.centerPath = [];
			this.forwardPath = [];
			this.reversePath = [];
			this.graphics.clear();
			return;
		}
		const dirA = a.resolveDirectionFor(posB);
		const dirB = b.resolveDirectionFor(posA);

		// `worldPos()` returns coords in the canvas's worldContainer
		// space. If this Link's graphics container is mounted somewhere
		// nested under that worldContainer (e.g. inside a process-graph
		// sub-renderer), drawing those coords directly would be offset
		// by the cumulative parent transform. Convert to the graphics
		// container's local space so the line lands at the actual
		// adapter centers regardless of nesting depth.
		const wc = a.canvas?.worldContainer ?? b.canvas?.worldContainer;
		const localA = wc ? this.container.toLocal(wc.toGlobal(posA)) : posA;
		const localB = wc ? this.container.toLocal(wc.toGlobal(posB)) : posB;

		let raw: Point[];
		switch (this.geometry) {
			case 'straight':
				raw = [{ x: localA.x, y: localA.y }, { x: localB.x, y: localB.y }];
				break;
			case 'bezier':
				raw = bezierPath(localA, dirA, localB, dirB, this.bezierSamples);
				break;
			case 'orthogonal':
				raw = computeLinkPath(localA, dirA, localB, dirB, this.minSegmentLength);
				break;
		}
		this.centerPath = this.applyOffset(raw, dirA, dirB);
		if (this.pair) {
			this.forwardPath = offsetPolyline(this.centerPath, this.pair.offset);
			// Mirror the reverse path so progress=0 starts at the destination.
			this.reversePath = offsetPolyline(this.centerPath, -this.pair.offset).reverse();
		} else {
			this.forwardPath = this.centerPath;
			this.reversePath = [];
		}
		this.draw();
	}

	/**
	 * Sample the rendered path at fraction `t ∈ [0, 1]`. By default
	 * `t = 0` is the link's `sampleFrom` adapter; pass `from: <other>`
	 * to flip the convention. With `pair` configured, pass
	 * `direction: 'reverse'` to sample the reverse lane.
	 */
	pointAt(t: number, opts?: PointAtOptions): Point {
		const direction = opts?.direction ?? 'forward';
		const path = this.pair == null
			? this.centerPath
			: (direction === 'forward' ? this.forwardPath : this.reversePath);
		if (path.length < 2) return { x: 0, y: 0 };
		const from = opts?.from ?? this.sampleFrom;
		const tt = (from === this.adapters[0]) ? t : 1 - t;
		return interpolatePolyline(path, tt);
	}

	/**
	 * Sample the centerline at fraction `t ∈ [0, 1]`, ignoring any
	 * `pair` offset. Useful for placing labels at the midpoint of a
	 * paired link without picking one of the two lanes.
	 */
	centerlinePointAt(t: number, opts?: { from?: Adapter }): Point {
		if (this.centerPath.length < 2) return { x: 0, y: 0 };
		const from = opts?.from ?? this.sampleFrom;
		const tt = (from === this.adapters[0]) ? t : 1 - t;
		return interpolatePolyline(this.centerPath, tt);
	}

	/** Read-only access to the current centerline polyline. */
	get path(): readonly Point[] {
		return this.centerPath;
	}

	/** Mount the link's graphics under a different parent container. */
	setParent(parent: Container): void {
		parent.addChild(this.container);
	}

	private applyOffset(path: Point[], dirA: CardinalDirection, dirB: CardinalDirection): Point[] {
		if (this.offsetForAdapter.size === 0) return path;
		// Sum offsets per adapter, mapping each to the path-orientation
		// signed offset (positive = "left of travel direction" per
		// `offsetPolyline`).
		let signedOffset = 0;
		const refA = this.offsetForAdapter.get(this.adapters[0]);
		if (refA !== undefined) {
			signedOffset += clockwiseOffsetToPathSigned(refA, dirA, /* atStart */ true);
		}
		const refB = this.offsetForAdapter.get(this.adapters[1]);
		if (refB !== undefined) {
			signedOffset += clockwiseOffsetToPathSigned(refB, dirB, /* atStart */ false);
		}
		if (signedOffset === 0) return path;
		return offsetPolyline(path, signedOffset);
	}

	private draw(): void {
		this.graphics.clear();
		if (this.centerPath.length < 2) return;
		const radius = this.style.cornerRadius ?? DEFAULT_CORNER_RADIUS;
		if (this.pair) {
			this.strokePath(this.forwardPath, this.style, radius);
			this.strokePath(this.reversePath, this.pair.reverseStyle ?? this.style, radius);
		} else {
			this.strokePath(this.centerPath, this.style, radius);
		}
		if (this.arrow) this.drawArrows();
		// Highlight overlay drawn last so it sits on top of the base
		// stroke. Inherits the base style's dash/cornerRadius so dashed
		// links stay dashed when flashed.
		if (this.highlight) {
			this.strokePath(this.centerPath, {
				color: this.highlight.color,
				width: this.highlight.width,
				alpha: this.highlight.alpha ?? 1,
				dash: this.style.dash,
				cornerRadius: this.style.cornerRadius,
			}, radius);
		}
	}

	private strokePath(path: Point[], style: LinkStyle, radius: number): void {
		if (path.length < 2) return;
		if (style.dash) {
			drawDashedPath(this.graphics, path, style.dash.len, style.dash.gap);
		} else {
			drawRoundedPolyline(this.graphics, path, radius);
		}
		this.graphics.stroke({
			color: style.color,
			width: style.width,
			alpha: style.alpha ?? 1,
		});
	}

	private drawArrows(): void {
		if (!this.arrow || this.centerPath.length < 2) return;
		const path = this.centerPath;
		if (this.arrow.at === 'end' || this.arrow.at === 'both') {
			const tip = path[path.length - 1];
			const before = path[path.length - 2];
			drawArrowhead(this.graphics, tip, tip.x - before.x, tip.y - before.y, this.arrow.size);
		}
		if (this.arrow.at === 'start' || this.arrow.at === 'both') {
			const tip = path[0];
			const after = path[1];
			drawArrowhead(this.graphics, tip, tip.x - after.x, tip.y - after.y, this.arrow.size);
		}
		this.graphics.fill({ color: this.style.color, alpha: this.style.alpha ?? 1 });
	}
}

// ─── Geometry ──────────────────────────────────────────────────────

/**
 * Compute the orthogonal zigzag path between two adapters per spec
 * §2.4.Geometry. Thin wrapper that delegates to the shared
 * `computeSimplePath` in `game/polyline.ts` — which is the single
 * source of truth for the spec's five cases (straight / Z-bend / L /
 * U-turn / compound) and the minimum-segment-length rule. The
 * `Connection` primitive used by consumer-side `visuals/Link` calls
 * the same function, so framework Links and consumer-side wires share
 * one geometry implementation.
 *
 * `CardinalDirection` ↔ `PortSide` mapping is `up↔top`, `down↔bottom`;
 * left/right pass through unchanged.
 */
export function computeLinkPath(
	posA: Point, dirA: CardinalDirection,
	posB: Point, dirB: CardinalDirection,
	minSegmentLength: number,
): Point[] {
	return computeSimplePath(
		posA, cardinalToSide(dirA),
		posB, cardinalToSide(dirB),
		minSegmentLength,
	);
}

/**
 * True iff the two adapters' directions point at each other along the
 * same axis with aligned perpendicular coord. Convenience predicate
 * over `computeSimplePath`'s straight case.
 */
export function isStraight(
	posA: Point, dirA: CardinalDirection,
	posB: Point, dirB: CardinalDirection,
): boolean {
	const opposite =
		(dirA === 'left' && dirB === 'right') ||
		(dirA === 'right' && dirB === 'left') ||
		(dirA === 'up' && dirB === 'down') ||
		(dirA === 'down' && dirB === 'up');
	if (!opposite) return false;
	const aIsH = dirA === 'left' || dirA === 'right';
	if (aIsH) {
		if (posA.y !== posB.y) return false;
		return (dirA === 'right' && posB.x > posA.x) || (dirA === 'left' && posB.x < posA.x);
	}
	if (posA.x !== posB.x) return false;
	return (dirA === 'down' && posB.y > posA.y) || (dirA === 'up' && posB.y < posA.y);
}

function cardinalToSide(dir: CardinalDirection): PortSide {
	switch (dir) {
		case 'up':    return 'top';
		case 'down':  return 'bottom';
		case 'left':  return 'left';
		case 'right': return 'right';
	}
}

// ─── Offset convention ─────────────────────────────────────────────

/**
 * Map a clockwise-from-adapter-direction offset to the
 * "left-of-travel-direction" signed offset that `offsetPolyline`
 * expects. Caller specifies whether the reference adapter is at the
 * START of the path (t=0) or the END (t=1) — that determines the
 * travel direction at the reference.
 *
 * Convention: at the start, the path travels in `dir`. At the end,
 * the path travels in the opposite of `dir` (it arrives at the
 * adapter pointing in dir, so the next-to-last segment moved in
 * `-dir`). Picking the other end therefore flips the sign.
 */
export function clockwiseOffsetToPathSigned(
	clockwisePx: number,
	dir: CardinalDirection,
	atStart: boolean,
): number {
	// At the start, travel direction = dir. Left-of-travel direction is
	// 90° counter-clockwise from travel. Clockwise px is the OPPOSITE
	// (90° clockwise from travel), so it negates left-of-travel.
	const sign = atStart ? -1 : +1;
	return sign * clockwisePx;
}

// ─── Drawing helpers ───────────────────────────────────────────────

/**
 * Stroke an orthogonal polyline with rounded corners at every interior
 * turn. Caller must call `g.stroke({...})` after this; we only build
 * the path.
 */
function drawRoundedPolyline(g: Graphics, points: Point[], cornerRadius: number): void {
	if (points.length < 2) return;
	if (points.length === 2) {
		g.moveTo(points[0].x, points[0].y);
		g.lineTo(points[1].x, points[1].y);
		return;
	}
	g.moveTo(points[0].x, points[0].y);
	for (let i = 1; i < points.length - 1; i++) {
		const prev = points[i - 1];
		const cur = points[i];
		const next = points[i + 1];
		const segIn = Math.hypot(cur.x - prev.x, cur.y - prev.y);
		const segOut = Math.hypot(next.x - cur.x, next.y - cur.y);
		const r = Math.min(cornerRadius, segIn / 2, segOut / 2);
		if (r <= 0.5) {
			g.lineTo(cur.x, cur.y);
			continue;
		}
		// Bend-start point on the incoming segment.
		const inDx = (cur.x - prev.x) / segIn;
		const inDy = (cur.y - prev.y) / segIn;
		const bendStart = {
			x: cur.x - inDx * r,
			y: cur.y - inDy * r,
		};
		// Bend-end point on the outgoing segment.
		const outDx = (next.x - cur.x) / segOut;
		const outDy = (next.y - cur.y) / segOut;
		const bendEnd = {
			x: cur.x + outDx * r,
			y: cur.y + outDy * r,
		};
		g.lineTo(bendStart.x, bendStart.y);
		g.quadraticCurveTo(cur.x, cur.y, bendEnd.x, bendEnd.y);
	}
	const last = points[points.length - 1];
	g.lineTo(last.x, last.y);
}

/**
 * Stroke `points` as alternating dash / gap segments, both lengths in
 * world pixels. Travels along the polyline accumulating distance,
 * flipping pen state at each dash/gap boundary.
 */
function drawDashedPath(g: Graphics, points: Point[], dashLen: number, gapLen: number): void {
	if (points.length < 2) return;
	let dashRemaining = dashLen;
	let isDash = true;
	g.moveTo(points[0].x, points[0].y);
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const segLen = Math.hypot(b.x - a.x, b.y - a.y);
		if (segLen === 0) continue;
		const ux = (b.x - a.x) / segLen;
		const uy = (b.y - a.y) / segLen;
		let traveled = 0;
		let cursorX = a.x;
		let cursorY = a.y;
		while (traveled < segLen) {
			const step = Math.min(dashRemaining, segLen - traveled);
			const nx = cursorX + ux * step;
			const ny = cursorY + uy * step;
			if (isDash) g.lineTo(nx, ny);
			else g.moveTo(nx, ny);
			cursorX = nx;
			cursorY = ny;
			traveled += step;
			dashRemaining -= step;
			if (dashRemaining <= 0.0001) {
				isDash = !isDash;
				dashRemaining = isDash ? dashLen : gapLen;
			}
		}
	}
}

/**
 * Build a polyline tracing a cubic Bézier between two adapters.
 * Control points are pulled along each adapter's direction so the
 * curve leaves and arrives tangent to the spec-§2.3 cardinals. Used
 * when consumers want a smooth curve instead of orthogonal zigzag —
 * e.g. animated agent → button lines.
 */
function bezierPath(
	posA: Point, dirA: CardinalDirection,
	posB: Point, dirB: CardinalDirection,
	samples: number,
): Point[] {
	const dist = Math.hypot(posB.x - posA.x, posB.y - posA.y);
	const pull = Math.max(40, dist * 0.4);
	const c1 = stepCardinal(posA, dirA, pull);
	const c2 = stepCardinal(posB, dirB, pull);
	const out: Point[] = [];
	for (let i = 0; i <= samples; i++) {
		const t = i / samples;
		out.push(cubicBezierAt(posA, c1, c2, posB, t));
	}
	return out;
}

function stepCardinal(p: Point, dir: CardinalDirection, len: number): Point {
	switch (dir) {
		case 'left':  return { x: p.x - len, y: p.y };
		case 'right': return { x: p.x + len, y: p.y };
		case 'up':    return { x: p.x, y: p.y - len };
		case 'down':  return { x: p.x, y: p.y + len };
	}
}

function cubicBezierAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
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

/**
 * Add a triangular arrowhead at `tip` pointing in the direction of
 * `(dx, dy)` (the incoming segment's tangent). Caller fills with the
 * link's color afterward — this only builds the path.
 */
function drawArrowhead(g: Graphics, tip: Point, dx: number, dy: number, size: number): void {
	const len = Math.hypot(dx, dy);
	if (len === 0) return;
	const ux = dx / len;
	const uy = dy / len;
	const sin = Math.sin(Math.PI / 6);
	const back = { x: tip.x - ux * size, y: tip.y - uy * size };
	const left = {
		x: back.x + (uy * sin) * size,
		y: back.y + (-ux * sin) * size,
	};
	const right = {
		x: back.x + (-uy * sin) * size,
		y: back.y + (ux * sin) * size,
	};
	g.moveTo(tip.x, tip.y);
	g.lineTo(left.x, left.y);
	g.lineTo(right.x, right.y);
	g.closePath();
}
