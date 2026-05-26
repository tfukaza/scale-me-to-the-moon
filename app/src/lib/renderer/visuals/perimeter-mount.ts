/**
 * Consumer-side `PerimeterMount` — pins a NodeVisual to a parent
 * container's perimeter and lets it slide along the four edges.
 *
 * The framework's `Adapter` (spec §2.3) intentionally leaves drag
 * behaviour to the consumer. This class is one off-the-shelf
 * implementation: a perimeter-locked drag controller plus a
 * NodeVisual mounted on top.
 *
 * Game code uses this for boundary-adapter NIC visuals; other
 * consumers can build different controllers (free-drag, snap-to-grid,
 * fixed) without touching the framework.
 */

import { Circle, type Container, type FederatedPointerEvent } from 'pixi.js';
import { NodeVisual } from './node-visual';
import {
	type PerimeterPoint,
	type PerimeterRect,
	type PerimeterSide,
	projectOnPerimeter,
	sideAtPoint,
} from '../framework/perimeter';

export interface PerimeterMountConfig<S> {
	visual: NodeVisual<S>;
	parent: Container;
	rect: PerimeterRect;
	initial: PerimeterPoint;
	hitRadius?: number;
	onChange?: (pos: PerimeterPoint, side: PerimeterSide) => void;
	onDragStart?: (mount: PerimeterMount<S>) => void;
}

export class PerimeterMount<S = unknown> {
	readonly visual: NodeVisual<S>;
	readonly rect: PerimeterRect;
	private _localX: number;
	private _localY: number;
	private readonly onChange?: (pos: PerimeterPoint, side: PerimeterSide) => void;

	constructor(config: PerimeterMountConfig<S>) {
		this.visual = config.visual;
		this.rect = config.rect;
		const projected = projectOnPerimeter(config.initial, config.rect);
		this._localX = projected.x;
		this._localY = projected.y;
		this.onChange = config.onChange;

		const c = this.visual.container;
		c.x = projected.x;
		c.y = projected.y;
		c.eventMode = 'static';
		c.cursor = 'grab';
		if (config.hitRadius !== undefined) {
			c.hitArea = new Circle(0, 0, config.hitRadius);
		}
		config.parent.addChild(c);
		c.on('pointerdown', (e: FederatedPointerEvent) => {
			c.cursor = 'grabbing';
			e.stopPropagation();
			config.onDragStart?.(this);
		});
	}

	get localX(): number { return this._localX; }
	get localY(): number { return this._localY; }
	get position(): PerimeterPoint { return { x: this._localX, y: this._localY }; }
	get side(): PerimeterSide { return sideAtPoint(this.position, this.rect); }

	setLocalFromWorld(world: PerimeterPoint, parentWorld: PerimeterPoint): void {
		const projected = projectOnPerimeter(
			{ x: world.x - parentWorld.x, y: world.y - parentWorld.y },
			this.rect,
		);
		this._localX = projected.x;
		this._localY = projected.y;
		this.visual.container.x = projected.x;
		this.visual.container.y = projected.y;
		this.onChange?.(projected, this.side);
	}

	endDrag(): void {
		this.visual.container.cursor = 'grab';
	}

	worldPos(parentWorld: PerimeterPoint): PerimeterPoint {
		return { x: parentWorld.x + this._localX, y: parentWorld.y + this._localY };
	}

	updateVisual(snapshot: S): void {
		this.visual.update(snapshot);
	}
}
