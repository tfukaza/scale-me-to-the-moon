/**
 * Object — the root concept of the node UI framework (spec §2.1).
 *
 * Every visible thing in the framework derives from this base. A
 * `CanvasObject` owns:
 *   - a Pixi `Container` for its children to render into;
 *   - a stable `id`;
 *   - parent / child relationships (objects can nest, spec §2.2);
 *   - hit-boxes that the consumer registers (the framework leans on
 *     PixiJS's pointer-event system to do the actual detection);
 *   - click / hover / focus / selected state, surfaced as callbacks;
 *   - a `zIndex` that the canvas's z-order policy honours.
 *
 * The class is **style-less** (spec §1.1): it provides no visuals of
 * its own. Consumers add visual children (Pixi `Graphics`, `Sprite`,
 * sub-`NodeVisual`s, …) to `container` to render the object however
 * they want, and react to state-change callbacks to swap styles.
 *
 * Communication with the simulation engine follows the spec's
 * sim ↔ visual rule:
 *   - `update(snapshot)` is the canonical sim → visual data path.
 *     Subclasses override to apply a fresh snapshot from the sim.
 *   - The state callbacks (`onClicked`, `onHoverChanged`, …) are the
 *     visual → sim path. Consumers wire these into typed sim
 *     callbacks; the framework never touches the sim directly.
 */

import { Container, Graphics, Circle, Rectangle, type FederatedPointerEvent } from 'pixi.js';
import type { Canvas } from './canvas';

/** Geometric shape for a hit-box, in the object's local coords. */
export type HitBoxShape =
	| { kind: 'rect'; x: number; y: number; width: number; height: number }
	| { kind: 'circle'; x: number; y: number; radius: number };

export interface HitBoxConfig {
	shape: HitBoxShape;
	/**
	 * Optional name to disambiguate when the consumer needs to know
	 * which hit-box was triggered. Surfaced on the click / hover
	 * callbacks.
	 */
	name?: string;
}

export interface CanvasObjectConfig {
	id?: string;
	/** Initial z-index. Higher values render on top of lower ones. */
	zIndex?: number;
	/** Optional parent — if omitted, the object is top-level on the canvas. */
	parent?: CanvasObject;
}

interface HitBoxRecord {
	name: string | undefined;
	graphics: Graphics;
}

let nextAutoId = 0;

export class CanvasObject<S = unknown> {
	readonly id: string;
	readonly container: Container;

	parent: CanvasObject | null = null;
	readonly children: CanvasObject[] = [];

	/** Set by `Canvas.register`. Null until then. */
	canvas: Canvas | null = null;

	private _zIndex: number;
	private _selected = false;
	private _hovered = false;
	private _focused = false;
	private hitBoxes: HitBoxRecord[] = [];

	/** Fired on a click that did not turn into a drag (pointerdown then pointerup with little movement). */
	onClicked?: (event: FederatedPointerEvent, hitBoxName?: string) => void;
	/** Fired when `hovered` flips. */
	onHoverChanged?: (hovered: boolean, hitBoxName?: string) => void;
	/** Fired when `selected` flips. */
	onSelectChanged?: (selected: boolean) => void;
	/** Fired when `focused` flips. */
	onFocusChanged?: (focused: boolean) => void;
	/** Fired on a pointerdown that may become a drag. The consumer's `dragController` decides what to do. */
	onPointerDown?: (event: FederatedPointerEvent, hitBoxName?: string) => void;
	/** Fired on a pointerup matching a previous pointerdown (regardless of drag/click). */
	onPointerUp?: (event: FederatedPointerEvent, hitBoxName?: string) => void;

	constructor(config: CanvasObjectConfig = {}) {
		this.id = config.id ?? `obj-${++nextAutoId}`;
		this.container = new Container();
		this._zIndex = config.zIndex ?? 0;
		if (config.parent) config.parent.addChild(this);
	}

	// ─── State ─────────────────────────────────────────────────────────

	get zIndex(): number { return this._zIndex; }
	setZIndex(z: number): void {
		if (z === this._zIndex) return;
		this._zIndex = z;
		this.canvas?.requestReorder(this.parent ?? null);
	}

	get selected(): boolean { return this._selected; }
	setSelected(value: boolean): void {
		if (value === this._selected) return;
		this._selected = value;
		this.canvas?.requestReorder(this.parent ?? null);
		this.onSelectChanged?.(value);
	}

	get hovered(): boolean { return this._hovered; }
	get focused(): boolean { return this._focused; }
	setFocused(value: boolean): void {
		if (value === this._focused) return;
		this._focused = value;
		this.onFocusChanged?.(value);
	}

	// ─── Hit-boxes ─────────────────────────────────────────────────────

	/**
	 * Register a hit-box. The framework wires Pixi's event system to it
	 * and dispatches click / hover events through this object's
	 * callbacks. Multiple hit-boxes per object are supported; each one
	 * can have a `name` so callbacks know which fired.
	 *
	 * Implementation note: each hit-box is a small invisible `Graphics`
	 * mounted as a child of this object's container with its `hitArea`
	 * set to the requested shape. Pixi's scene-graph hit-test handles
	 * the dispatch.
	 */
	addHitBox(config: HitBoxConfig): void {
		const g = new Graphics();
		g.eventMode = 'static';
		g.cursor = 'pointer';
		g.hitArea = shapeToHitArea(config.shape);
		// Drawing a transparent fill is necessary for some Pixi versions
		// to register the hit area; alpha:0 is fine.
		drawShape(g, config.shape);
		const record: HitBoxRecord = { name: config.name, graphics: g };
		this.hitBoxes.push(record);
		this.container.addChild(g);
		g.on('pointerdown', (e) => this.handlePointerDown(e, record));
		g.on('pointerup',   (e) => this.handlePointerUp(e, record));
		g.on('pointerover', () => this.handlePointerOver(record));
		g.on('pointerout',  () => this.handlePointerOut(record));
	}

	clearHitBoxes(): void {
		for (const h of this.hitBoxes) {
			h.graphics.removeAllListeners();
			h.graphics.destroy();
		}
		this.hitBoxes.length = 0;
	}

	// ─── Children / parent ─────────────────────────────────────────────

	addChild(child: CanvasObject): void {
		if (child.parent === this) return;
		if (child.parent) child.parent.removeChild(child);
		child.parent = this;
		this.children.push(child);
		this.container.addChild(child.container);
		this.canvas?.adopt(child);
	}

	removeChild(child: CanvasObject): void {
		const i = this.children.indexOf(child);
		if (i < 0) return;
		this.children.splice(i, 1);
		child.parent = null;
		this.container.removeChild(child.container);
	}

	// ─── Sim → Visual snapshot pattern ─────────────────────────────────

	/**
	 * Apply a fresh snapshot from the simulation. This is the **only**
	 * sim → visual data path the framework sanctions. Subclasses
	 * override; the default is a no-op (objects with no per-frame state).
	 *
	 * The snapshot type is the class-level generic `S` (defaults to
	 * `unknown`). Subclasses with per-frame state should specify it,
	 * e.g. `class MyVisual extends CanvasObject<MySnapshot>`.
	 */
	update(_snapshot: S): void {
		// no-op; subclasses override
	}

	/**
	 * Optional consumer hook: world-relative-to-this-object position of
	 * a named port. Subclasses that expose multiple snap points by
	 * name (consumer-side concept; not part of the framework's adapter
	 * model) override this to return the local-coord position of a
	 * port. Returns `null` if no such port exists. Default returns
	 * `null` for every name.
	 *
	 * The framework itself does not consume `portLocalPos` — links
	 * connect adapters directly. This hook exists so older renderer
	 * code that looks up "the port named 'left' on this visual" can
	 * keep working without naming each port as its own framework
	 * Adapter object.
	 */
	portLocalPos(_name: string): { x: number; y: number; side: import('./perimeter').PerimeterSide } | null {
		return null;
	}

	destroy(): void {
		this.clearHitBoxes();
		for (const child of this.children) child.destroy();
		this.children.length = 0;
		this.parent?.removeChild(this);
		this.canvas?.disown(this);
		this.container.destroy({ children: true });
	}

	// ─── Internal: pointer event routing ───────────────────────────────

	private pointerDownPos: { x: number; y: number } | null = null;
	private pointerDownHitBox: HitBoxRecord | null = null;

	private handlePointerDown(e: FederatedPointerEvent, hb: HitBoxRecord): void {
		this.pointerDownPos = { x: e.global.x, y: e.global.y };
		this.pointerDownHitBox = hb;
		this.onPointerDown?.(e, hb.name);
	}

	private handlePointerUp(e: FederatedPointerEvent, hb: HitBoxRecord): void {
		this.onPointerUp?.(e, hb.name);
		// Click detection: same hit-box, small movement.
		const down = this.pointerDownPos;
		this.pointerDownPos = null;
		const downHb = this.pointerDownHitBox;
		this.pointerDownHitBox = null;
		if (!down || downHb !== hb) return;
		const dx = e.global.x - down.x;
		const dy = e.global.y - down.y;
		if (dx * dx + dy * dy <= CLICK_THRESHOLD_SQ) {
			this.onClicked?.(e, hb.name);
		}
	}

	private handlePointerOver(hb: HitBoxRecord): void {
		if (this._hovered) return;
		this._hovered = true;
		this.onHoverChanged?.(true, hb.name);
	}

	private handlePointerOut(hb: HitBoxRecord): void {
		if (!this._hovered) return;
		this._hovered = false;
		this.onHoverChanged?.(false, hb.name);
	}
}

/** Click-vs-drag threshold in screen pixels. Matches the previous renderer's DRAG_THRESHOLD. */
const CLICK_THRESHOLD_SQ = 5 * 5;

function shapeToHitArea(shape: HitBoxShape): Circle | Rectangle {
	if (shape.kind === 'circle') return new Circle(shape.x, shape.y, shape.radius);
	return new Rectangle(shape.x, shape.y, shape.width, shape.height);
}

function drawShape(g: Graphics, shape: HitBoxShape): void {
	if (shape.kind === 'circle') g.circle(shape.x, shape.y, shape.radius);
	else g.rect(shape.x, shape.y, shape.width, shape.height);
	// Transparent fill — required for hit-area registration on some Pixi versions.
	g.fill({ color: 0x000000, alpha: 0 });
}
