/**
 * Coordinate-system conversions (spec §3).
 *
 * The framework defines three coordinate systems:
 *   - **World** (§3.1): the canvas's absolute coord space. Default
 *     for everything; one canvas → one world coord system.
 *   - **Camera** (§3.2): screen-space, the world transformed by the
 *     camera's pan + zoom. Used at the input/output boundary.
 *   - **Parent-relative** (§3.3): an object's offset from its parent.
 *
 * This module is the **only** sanctioned path for cross-coord
 * conversions in the framework. Inline `toGlobal` / `toLocal` walks
 * elsewhere are out of bounds.
 */

import type { Container } from 'pixi.js';

export interface Point2D { x: number; y: number }

export interface Camera {
	/** Camera position in world coords (centre of the visible region). */
	x: number;
	y: number;
	/** Zoom factor: 1 = 1 world px per screen px. >1 = zoomed in. */
	zoom: number;
	/** Screen viewport size, used to centre the camera. */
	viewportWidth: number;
	viewportHeight: number;
}

/**
 * Translate a point in `container`'s local coords to the world
 * coordinate space (the local space of `worldContainer`). Walks the
 * Pixi parent chain via `toGlobal` then maps back through the world
 * container's inverse transform.
 *
 * Replaces the inline `containerToWorldPos` implementations that
 * used to live in `process-renderer.ts`.
 */
export function containerToWorld(
	container: Container,
	worldContainer: Container,
	localPoint: Point2D = { x: 0, y: 0 },
): Point2D {
	const global = container.toGlobal(localPoint);
	const local = worldContainer.toLocal(global);
	return { x: local.x, y: local.y };
}

/**
 * Translate a world point into a parent's local coord space (Pixi
 * `toLocal` from world coords).
 */
export function worldToParentLocal(
	parent: Container,
	worldContainer: Container,
	worldPoint: Point2D,
): Point2D {
	// Re-stage world point as if it were already local to the world,
	// then convert to parent-local via Pixi.
	const global = worldContainer.toGlobal(worldPoint);
	const local = parent.toLocal(global);
	return { x: local.x, y: local.y };
}

/**
 * Camera (screen) → world coords. Inverse of `worldToCamera`.
 *
 * Screen origin is the top-left of the viewport. The camera's `(x, y)`
 * is the world point at the screen centre; world units scale with
 * `zoom`. Use this to translate a click position to the world point
 * the user actually pointed at.
 */
export function cameraToWorld(screen: Point2D, camera: Camera): Point2D {
	return {
		x: camera.x + (screen.x - camera.viewportWidth / 2) / camera.zoom,
		y: camera.y + (screen.y - camera.viewportHeight / 2) / camera.zoom,
	};
}

/**
 * World → camera (screen) coords. Inverse of `cameraToWorld`. Use this
 * to position a screen-pinned UI overlay at a world location, or to
 * test whether a world point is on-screen.
 */
export function worldToCamera(world: Point2D, camera: Camera): Point2D {
	return {
		x: (world.x - camera.x) * camera.zoom + camera.viewportWidth / 2,
		y: (world.y - camera.y) * camera.zoom + camera.viewportHeight / 2,
	};
}
