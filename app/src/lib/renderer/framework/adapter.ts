/**
 * Adapter — the unified "place a line attaches to" (spec §2.3).
 *
 * Replaces the old set of overlapping concepts (`NodePort`,
 * `PerimeterMount`, the consumer-side `AdapterNode`). One class, no
 * networking semantics, no styling.
 *
 * An Adapter is a `CanvasObject`, so it inherits draggability,
 * hit-testing, click/hover/focus state, and z-order from the base.
 * What an Adapter adds on top:
 *
 *  - **Direction** — one of the four cardinals (`left`, `right`, `up`,
 *    `down`) or the special value `auto`. Determines the orientation
 *    every Link attached to this adapter must enter / exit at.
 *  - **Center point** — the canonical local-coord position used as the
 *    anchor for Link endpoints, auto-offset spreads, and the default
 *    hit-box. Defaults to the origin; overridable.
 *  - **Relay flag** — tags the adapter as a pure visual relay (spec
 *    §2.3 "Relay adapter"). Defaults to `direction = 'auto'`.
 *  - A default circular hit-box around the center point so Links and
 *    the consumer-supplied visual share the same target zone.
 *
 * Drag behaviour is **not** baked in: the framework exposes
 * `onPointerDown` / `onPointerUp` on the base class; the consumer
 * decides what to do (perimeter-locked slide, free-drag, snap, fixed,
 * etc.) per the spec's "Drag behaviour" subsection.
 */

import { CanvasObject, type CanvasObjectConfig } from './object';

export type CardinalDirection = 'left' | 'right' | 'up' | 'down';
export type AdapterDirection = CardinalDirection | 'auto';

export interface AdapterConfig extends CanvasObjectConfig {
	/** Defaults to `'right'` for non-relay adapters and `'auto'` for relays. */
	direction?: AdapterDirection;
	/** Local-coord canonical position. Defaults to the origin. */
	centerPoint?: { x: number; y: number };
	/** Tags this adapter as a pure visual relay. Defaults to `false`. */
	isRelay?: boolean;
	/** Circular hit-box radius around the center point. Defaults to 12 px (world). */
	hitRadius?: number;
}

/** Default hit-box radius if the consumer does not override it. */
export const DEFAULT_ADAPTER_HIT_RADIUS = 12;

export class Adapter<S = unknown> extends CanvasObject<S> {
	direction: AdapterDirection;
	centerPoint: { x: number; y: number };
	readonly isRelay: boolean;
	readonly hitRadius: number;

	constructor(config: AdapterConfig = {}) {
		super(config);
		this.isRelay = config.isRelay ?? false;
		this.direction = config.direction ?? (this.isRelay ? 'auto' : 'right');
		this.centerPoint = config.centerPoint ?? { x: 0, y: 0 };
		this.hitRadius = config.hitRadius ?? DEFAULT_ADAPTER_HIT_RADIUS;

		// Default hit-box: a small circle at the center point. The
		// consumer can call `clearHitBoxes` + `addHitBox` to override.
		this.addHitBox({
			shape: {
				kind: 'circle',
				x: this.centerPoint.x,
				y: this.centerPoint.y,
				radius: this.hitRadius,
			},
		});
	}

	/**
	 * Resolve the adapter's direction for a specific link partner.
	 *
	 * For preconfigured cardinals this just returns the configured
	 * value. For `'auto'` it returns the cardinal that points most
	 * directly from this adapter's world position toward
	 * `partnerWorld`. Used by Links every time they redraw.
	 *
	 * If the adapter isn't yet placed on a Canvas (no world position
	 * resolvable), falls back to `'right'`.
	 */
	resolveDirectionFor(partnerWorld: { x: number; y: number }): CardinalDirection {
		if (this.direction !== 'auto') return this.direction;
		const me = this.worldPos();
		if (!me) return 'right';
		return cardinalToward(me, partnerWorld);
	}

	/**
	 * World-coord position of the adapter's center point, walking the
	 * Pixi parent chain. Returns null if the adapter isn't mounted on
	 * a canvas yet (no parent chain to walk).
	 *
	 * Subclasses can override this when their position is derived from
	 * something the parent chain can't represent — e.g. a sim-layer
	 * port whose coords come from game state, or a derived position
	 * offset from a draggable mount. Default implementation suffices
	 * for any adapter parented at the right place in the Pixi tree.
	 */
	worldPos(): { x: number; y: number } | null {
		const wc = this.canvas?.worldContainer;
		if (!wc) return null;
		const global = this.container.toGlobal({
			x: this.centerPoint.x,
			y: this.centerPoint.y,
		});
		const local = wc.toLocal(global);
		return { x: local.x, y: local.y };
	}
}

/**
 * Cardinal pointing from `from` toward `to`. Picks the dominant axis;
 * ties prefer horizontal. Pure function — exported for testing.
 */
export function cardinalToward(
	from: { x: number; y: number },
	to: { x: number; y: number },
): CardinalDirection {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
	return dy >= 0 ? 'down' : 'up';
}
