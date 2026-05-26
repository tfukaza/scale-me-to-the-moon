/**
 * Consumer-side wrapper around the framework's `Adapter` that draws a
 * small visible circle — the "port" the player sees on a node's edge.
 *
 * The framework unifies all attachment points under `Adapter` (spec
 * §2.3) and intentionally provides no visuals (spec §1.1). This file
 * is the consumer's chosen visual representation: a circle with a
 * configurable radius, fill, and stroke. The framework handles
 * snap-point semantics (direction, hit-box, click/hover state); the
 * consumer handles how it looks.
 */

import { Graphics } from 'pixi.js';
import type { PerimeterSide } from '../framework/perimeter';
import { Adapter, type CardinalDirection } from '../framework/adapter';

const SIDE_TO_DIR: Record<PerimeterSide, CardinalDirection> = {
	left: 'left',
	right: 'right',
	top: 'up',
	bottom: 'down',
};

export interface NodePortConfig {
	x: number;
	y: number;
	side: PerimeterSide;
	radius?: number;
	borderColor?: number;
	fillColor?: number;
	borderWidth?: number;
}

export const PORT_DEFAULT_RADIUS = 5;

export class NodePort extends Adapter {
	readonly side: PerimeterSide;

	constructor(config: NodePortConfig) {
		super({
			direction: SIDE_TO_DIR[config.side],
			hitRadius: config.radius ?? PORT_DEFAULT_RADIUS,
		});
		this.side = config.side;
		this.container.x = config.x;
		this.container.y = config.y;

		const circle = new Graphics();
		circle.circle(0, 0, config.radius ?? PORT_DEFAULT_RADIUS);
		circle.fill(config.fillColor ?? 0xffffff);
		circle.stroke({
			color: config.borderColor ?? 0xd1d9e0,
			width: config.borderWidth ?? 1.5,
		});
		// Add behind the framework's default hit-box graphic so the
		// visible stroke isn't covered.
		this.container.addChildAt(circle, 0);
	}

	get localX(): number { return this.container.x; }
	get localY(): number { return this.container.y; }
}
