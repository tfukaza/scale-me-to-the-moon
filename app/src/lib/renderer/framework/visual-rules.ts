/**
 * Single source of truth for visual consistency rules across every
 * NodeVisual / Connection in the renderer. The numbers here used to be
 * scattered as magic constants in renderer.ts, process-renderer.ts, and
 * internet-box-renderer.ts — Phase 4.3 collapses them.
 *
 * See docs/TODO-rendering-framework.md "Visual consistency rules" for
 * the design rationale. The short version: one number per rule, no
 * per-node-type overrides, the framework enforces it so it can't drift.
 */

/**
 * Corner radius applied to every roundRect-shaped node body. Replaces
 * the previous mix of {4, 6, 8, 12}. Glow strokes that wrap a body get
 * `CORNER_RADIUS + 2` so their inner edge sits flush with the body.
 *
 * Decorative small radii (badge tags, internet-box buttons) keep their
 * own values — they are UI chrome, not node bodies.
 */
export const CORNER_RADIUS = 8;

/**
 * Pixel grid that all node positions snap to. Mirrors `GRID_SPACING` in
 * `app/src/lib/game/grid.ts` — exported here so framework code that
 * places visuals can apply the same snap without importing across
 * layers.
 */
export const GRID_SPACING = 20;
