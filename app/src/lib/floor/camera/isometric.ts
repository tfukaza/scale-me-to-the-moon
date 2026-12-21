import { type Point } from '$lib/game/polyline';
/** An axis-aligned floor footprint in board units. */
export interface Footprint {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

import { tileCenter, tileSize, machineRadius, footprintRadius, type Machine, type RimPort, type deckBounds } from '../../game/service/topology';
import { deckTile } from './deck-grid';

// Each floor tile advances exactly 24 by 14 native pixels on either axis.
const horizontal = deckTile.x / tileSize;
const vertical = deckTile.y / tileSize;
export const floorAspectRatio = vertical / horizontal;
export function rimPoint(center: Point, radius: number, port: RimPort, wallHalfLength = radius): Point {
	const t = Math.max(-wallHalfLength, Math.min(wallHalfLength, port.offset));
	switch (port.side) {
		case 'right': return { x: center.x + radius, y: center.y + t };
		case 'left': return { x: center.x - radius, y: center.y + t };
		case 'top': return { x: center.x + t, y: center.y - radius };
		case 'bottom': return { x: center.x + t, y: center.y + radius };
	}
}

// Local projected edge for both the pixel stroke and its pointer target.
export function rimEdge(radius: number, side: RimPort['side'], halfHeight = radius) {
	const verticalWall = side === 'right' || side === 'left';
	const depth = verticalWall ? radius : halfHeight, reach = verticalWall ? halfHeight : radius;
	const end = (offset: number) => {
		const p = rimPoint({ x: 0, y: 0 }, depth, { side, offset }, reach);
		return { x: (p.x - p.y) * horizontal, y: (p.x + p.y) * vertical };
	};
	return [end(-reach), end(reach)] as const;
}
const origin = { x: 314, y: 92 };

export function project(p: Point): Point {
	return { x: origin.x + (p.x - p.y) * horizontal, y: origin.y + (p.x + p.y) * vertical };
}

export function unproject(p: Point): Point {
	const across = (p.x - origin.x) / horizontal;
	const down = (p.y - origin.y) / vertical;
	return { x: (down + across) / 2, y: (down - across) / 2 };
}

export function clampPlacement(p: Point, bounds: ReturnType<typeof deckBounds>, margin = machineRadius): Point {
	// Clamp tile indices, so positions at the rim stay on whole cells too.
	return {
		x: Math.max(bounds.x + margin, Math.min(tileCenter(bounds.x + bounds.width - margin, bounds.x, margin), tileCenter(p.x, bounds.x, margin))),
		y: Math.max(bounds.y + margin, Math.min(tileCenter(bounds.y + bounds.height - margin, bounds.y, margin), tileCenter(p.y, bounds.y, margin))),
	};
}

// The socket is flush with the vertical wall. Its height is applied only
// after projection so the routing and drop tests stay in board coordinates.
export type CableNode = Pick<Machine, 'id' | 'kind' | 'art' | 'x' | 'y'> & {
	/** Rectangular yards are measured in board units, independently on each axis. */
	span?: { width: number; height: number };
};
export function socketRadius(node: CableNode, side: RimPort['side'] = 'right') {
	if (node.span) return (side === 'left' || side === 'right' ? node.span.width : node.span.height) / 2;
	return footprintRadius(node.kind, node.art);
}

export function footprintOf(node: CableNode): Footprint {
	const x = socketRadius(node), y = socketRadius(node, 'bottom');
	return { left: node.x - x, right: node.x + x, top: node.y - y, bottom: node.y + y };
}
