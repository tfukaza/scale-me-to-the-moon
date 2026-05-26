/**
 * Canvas — single global registry + z-order policy for the framework
 * (spec §2.1 #5, "There is only ever one canvas").
 *
 * Owns:
 *   - the world-coord container that every top-level `CanvasObject`
 *     is mounted into;
 *   - the registry of every live object on the canvas;
 *   - the z-order policy (insertion order default, selected lifted,
 *     explicit `zIndex` overrides);
 *   - a single selection slot (the currently-selected object, if any).
 *
 * The framework keeps Canvas deliberately small. Camera transforms,
 * panning, zooming, and rendering are consumer concerns — Canvas just
 * tracks objects and re-orders Pixi children when state changes.
 */

import { Container } from 'pixi.js';
import { CanvasObject } from './object';

export interface CanvasConfig {
	/** Top-level Pixi container that hosts every top-level object. */
	worldContainer: Container;
}

export class Canvas {
	readonly worldContainer: Container;
	/** Every registered object, regardless of nesting depth. */
	readonly objects: Set<CanvasObject> = new Set();
	/** Currently-selected object, or null. Single-selection model. */
	private _selected: CanvasObject | null = null;
	/** Per-parent dirty flag — re-sort children when something asked for it. */
	private dirtyParents: Set<CanvasObject | null> = new Set();

	constructor(config: CanvasConfig) {
		this.worldContainer = config.worldContainer;
	}

	/**
	 * Register a top-level object. The object's container is added to
	 * the world container; nested children get registered automatically
	 * via `adopt`.
	 */
	register(obj: CanvasObject): void {
		this.adopt(obj);
		if (!obj.parent) {
			this.worldContainer.addChild(obj.container);
		}
	}

	/**
	 * Internal: add an object (and its descendants) to the canvas's
	 * tracking set. Called by `register` for the root; called by
	 * `CanvasObject.addChild` when a child is reparented onto a
	 * canvas-aware parent.
	 */
	adopt(obj: CanvasObject): void {
		if (obj.canvas === this) return;
		obj.canvas = this;
		this.objects.add(obj);
		for (const child of obj.children) this.adopt(child);
		this.requestReorder(obj.parent ?? null);
	}

	/** Internal: untrack an object. Called from `CanvasObject.destroy`. */
	disown(obj: CanvasObject): void {
		this.objects.delete(obj);
		if (this._selected === obj) this._selected = null;
	}

	// ─── Selection (single-selection model) ────────────────────────────

	get selected(): CanvasObject | null { return this._selected; }

	select(obj: CanvasObject | null): void {
		if (obj === this._selected) return;
		const prev = this._selected;
		this._selected = obj;
		if (prev) prev.setSelected(false);
		if (obj) obj.setSelected(true);
	}

	// ─── Z-order ───────────────────────────────────────────────────────

	/**
	 * Mark the children of `parent` (or the world root if null) as
	 * needing a z-order pass on the next `reorderNow`. Callers can
	 * batch many requests in one frame; the actual sort happens once.
	 */
	requestReorder(parent: CanvasObject | null): void {
		this.dirtyParents.add(parent);
	}

	/**
	 * Run any pending re-orders. Call once per frame from the
	 * renderer's tick. Cheap when nothing is dirty.
	 */
	reorderNow(): void {
		if (this.dirtyParents.size === 0) return;
		for (const parent of this.dirtyParents) {
			const siblings = parent ? parent.children : this.topLevel();
			const container = parent ? parent.container : this.worldContainer;
			this.sortAndApply(siblings, container);
		}
		this.dirtyParents.clear();
	}

	private topLevel(): CanvasObject[] {
		const out: CanvasObject[] = [];
		for (const obj of this.objects) if (!obj.parent) out.push(obj);
		return out;
	}

	private sortAndApply(siblings: CanvasObject[], container: Container): void {
		// Stable sort by effective z; Array.prototype.sort is stable in
		// modern JS engines, so equal-z objects keep insertion order.
		const sorted = siblings.slice().sort(
			(a, b) => effectiveZ(a) - effectiveZ(b),
		);
		// Re-apply child order on the parent container.
		for (let i = 0; i < sorted.length; i++) {
			container.setChildIndex(sorted[i].container, i);
		}
	}
}

/**
 * Effective z-order = explicit `zIndex` + selection lift. The
 * selection lift is large enough that any selected object beats any
 * unselected one regardless of zIndex, but two selected objects still
 * sort by zIndex among themselves.
 */
const SELECTED_LIFT = 1_000_000;

function effectiveZ(obj: CanvasObject): number {
	return obj.zIndex + (obj.selected ? SELECTED_LIFT : 0);
}
