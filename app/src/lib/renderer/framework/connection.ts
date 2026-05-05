import { Container, Graphics } from 'pixi.js';
import {
	orthogonalPath, straightPath, bezierPath,
	drawRoundedPath, drawDashedPath, drawArrowhead,
	type ConnectionEnd,
} from './connection-paths';
import { interpolatePolyline, offsetPolyline, type Point } from '../../game/polyline';

export type ConnectionGeometry = 'orthogonal' | 'straight' | 'bezier';

export interface ConnectionStyle {
	color: number;
	width: number;
	alpha?: number;
	dash?: { len: number; gap: number };
	/** Rounded-corner radius for orthogonal turns. Default 4. */
	cornerRadius?: number;
}

export interface ConnectionPair {
	/** Perpendicular offset (px) of each line from the centerline. */
	offset: number;
	/** Optional override style for the reverse line. */
	reverseStyle?: ConnectionStyle;
}

export interface ConnectionArrow {
	at: 'end' | 'start' | 'both';
	/** Length in pixels from base to tip. */
	size: number;
}

export interface ConnectionConfig {
	from: ConnectionEnd;
	to: ConnectionEnd;
	/** Defaults to 'orthogonal'. */
	geometry?: ConnectionGeometry;
	style: ConnectionStyle;
	pair?: ConnectionPair;
	arrow?: ConnectionArrow;
	/** Number of samples for bezier geometry. Default 24. */
	bezierSamples?: number;
}

const DEFAULT_CORNER_RADIUS = 4;
const DEFAULT_BEZIER_SAMPLES = 24;

/**
 * The single line primitive. One class for every node→node line in the
 * renderer. Default geometry is orthogonal with rounded corners and
 * optional arrowheads — the common case is the default.
 *
 * See docs/TODO-rendering-framework.md for the migration plan that
 * collapses 6+ ad-hoc drawing call sites into instances of this class.
 */
export class Connection {
	readonly container: Container;
	private graphics: Graphics;
	private from: ConnectionEnd;
	private to: ConnectionEnd;
	private geometry: ConnectionGeometry;
	private style: ConnectionStyle;
	private pair?: ConnectionPair;
	private arrow?: ConnectionArrow;
	private bezierSamples: number;

	// Cached polylines used by pointAt for animation.
	private centerPath: Point[] = [];
	private forwardPath: Point[] = [];
	private reversePath: Point[] = [];

	constructor(config: ConnectionConfig) {
		this.from = config.from;
		this.to = config.to;
		this.geometry = config.geometry ?? 'orthogonal';
		this.style = config.style;
		this.pair = config.pair;
		this.arrow = config.arrow;
		this.bezierSamples = config.bezierSamples ?? DEFAULT_BEZIER_SAMPLES;
		this.container = new Container();
		this.graphics = new Graphics();
		this.container.addChild(this.graphics);
		this.redraw();
	}

	/**
	 * Sample the path at parametric position t ∈ [0,1].
	 * For pair lines, `direction` selects the forward (default) or reverse
	 * line. For non-paired lines, `direction` is ignored.
	 */
	pointAt(t: number, direction: 'forward' | 'reverse' = 'forward'): Point {
		const path = this.pair == null
			? this.centerPath
			: direction === 'forward' ? this.forwardPath : this.reversePath;
		return interpolatePolyline(path, t);
	}

	/**
	 * Sample the centerline (the geometric midline, ignoring any pair
	 * offset) at parametric position t ∈ [0,1]. Useful for placing a
	 * label between the forward/reverse pair of lines.
	 */
	centerlinePointAt(t: number): Point {
		return interpolatePolyline(this.centerPath, t);
	}

	/**
	 * Read-only access to the centerline polyline. Same array reference is
	 * returned across frames; entries are replaced in-place on `update()`.
	 * Useful when other code needs the raw path to chain segments
	 * (e.g. pipeline segment polylines).
	 */
	get centerline(): readonly Point[] {
		return this.centerPath;
	}

	/** Re-route the line. Call when endpoints move. */
	update(from: ConnectionEnd, to: ConnectionEnd): void {
		this.from = from;
		this.to = to;
		this.redraw();
	}

	/** Replace the style and redraw without recomputing geometry. */
	setStyle(style: ConnectionStyle): void {
		this.style = style;
		this.redraw();
	}

	destroy(): void {
		this.container.destroy({ children: true });
	}

	private redraw(): void {
		this.graphics.clear();
		this.centerPath = this.computeCenterPath();
		if (this.pair) {
			this.forwardPath = offsetPolyline(this.centerPath, this.pair.offset);
			// Reverse path's points are flipped so pointAt(t=0, 'reverse') lands
			// at the destination — matches the old edgeReversePaths semantics
			// where a reverse-direction packet at progress=0 starts at its
			// origin (the far end of the wire) and travels back to the source.
			this.reversePath = offsetPolyline(this.centerPath, -this.pair.offset).reverse();
			this.strokePath(this.forwardPath, this.style);
			this.strokePath(this.reversePath, this.pair.reverseStyle ?? this.style);
		} else {
			this.forwardPath = this.centerPath;
			this.reversePath = [];
			this.strokePath(this.centerPath, this.style);
		}
		if (this.arrow) this.drawArrows();
	}

	private computeCenterPath(): Point[] {
		switch (this.geometry) {
			case 'straight':   return straightPath(this.from, this.to);
			case 'bezier':     return bezierPath(this.from, this.to, this.bezierSamples);
			case 'orthogonal': return orthogonalPath(this.from, this.to);
		}
	}

	private strokePath(path: Point[], style: ConnectionStyle): void {
		if (path.length < 2) return;
		const radius = style.cornerRadius ?? DEFAULT_CORNER_RADIUS;
		if (style.dash) {
			drawDashedPath(this.graphics, path, style.dash.len, style.dash.gap);
		} else {
			drawRoundedPath(this.graphics, path, radius);
		}
		this.graphics.stroke({
			color: style.color,
			width: style.width,
			alpha: style.alpha ?? 1,
		});
	}

	private drawArrows(): void {
		if (!this.arrow) return;
		const path = this.centerPath;
		if (path.length < 2) return;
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

export type { ConnectionEnd } from './connection-paths';
