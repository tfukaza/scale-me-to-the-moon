import { floorAspectRatio, project, unproject } from '../../factory/isometric';
import { tileSize } from '../../factory/topology';
import type { Point } from '../../game/polyline';
import type { Board } from '../scene';

/** Deck axes are measured in tiles. Height is measured in native art pixels. */
export interface WorldPoint {
	readonly u: number;
	readonly v: number;
	readonly z: number;
}

export interface Foundation extends WorldPoint {
	readonly pad: number;
	readonly tiles: number;
}

interface Bounds { readonly left: number; readonly top: number }
export const groundOffset = 16; // feet to sprite registration, once per building
const zero = project({ x: 0, y: 0 });
const step = project({ x: tileSize / 2, y: 0 });
export const halfTile = { x: step.x - zero.x, y: step.y - zero.y };

export function deckOrigin({ w, h }: Pick<Board, 'w' | 'h'>) {
	return { cx: Math.round(w / 2), cy: Math.round(h / 2) };
}

export function atOffset(parent: WorldPoint, u: number, v: number, z: number): WorldPoint {
	return { u: parent.u + u, v: parent.v + v, z: parent.z + z };
}

/** The save format counts projected half steps across and down. */
export function placedAt(parent: WorldPoint, { x, y }: Point) {
	return atOffset(parent, (y + x) / 4, (y - x) / 4, 0);
}

export class WorkshopCamera {
	private readonly origin: ReturnType<typeof deckOrigin>;
	constructor(board: Pick<Board, 'w' | 'h'>, readonly unit = 1) {
		this.origin = deckOrigin(board);
	}

	/** Continuous through projection. Round only the final sprite or bracket. */
	project({ u, v, z }: WorldPoint): Point {
		const p = project({ x: u * tileSize, y: v * tileSize });
		return { x: this.origin.cx + p.x - zero.x, y: this.origin.cy + p.y - zero.y - z };
	}

	onPlane({ x, y }: Point, z: number): WorldPoint {
		const p = unproject({ x: x - this.origin.cx + zero.x, y: y - this.origin.cy + zero.y + z });
		return { u: p.x / tileSize, v: p.y / tileSize, z };
	}

	feet(anchor: Point): WorldPoint {
		return this.onPlane({ x: anchor.x, y: anchor.y - groundOffset }, 0);
	}

	anchor(position: WorldPoint): Point {
		const p = this.project(position);
		return { x: Math.round(p.x), y: Math.round(p.y) + groundOffset };
	}

	/** Bounds are the art field's client rectangle, including scroll and pan. */
	pick(pointer: { clientX: number; clientY: number }, bounds: Bounds, z: number) {
		return this.onPlane({
			x: (pointer.clientX - bounds.left) / this.unit,
			y: (pointer.clientY - bounds.top) / this.unit,
		}, z);
	}

	/** Rebuild on layout changes. All lookups keep the pad's identity,
	 * even when a preview or a cached background submits parts out of order. */
	register(parts: readonly Foundation[]) {
		const bases = new Array<Foundation>(parts.length);
		const positions = new Array<Point>(parts.length);
		for (const part of parts) {
			if (!Number.isInteger(part.pad) || part.pad < 0 || part.pad >= parts.length || bases[part.pad])
				throw new RangeError('Expected one foundation per pad');
			bases[part.pad] = part;
			positions[part.pad] = this.anchor(part);
		}
		return { camera: this, bases, positions, order: foundationOrder(parts) };
	}

	plate(position: WorldPoint, radius: number) {
		const center = this.project(position);
		const x = Math.round(center.x), y = Math.round(center.y);
		return {
			x, y, radius, rise: Math.round(radius * floorAspectRatio),
			left: x * this.unit, top: y * this.unit,
		};
	}
}

// Square foundations sit on the same plane. If one lies in front along
// u and their projections overlap, the opposing v offset must be smaller
// than that separation (and vice versa). Thus u+v orders every such pair.
// Break equal-depth ties from left to right, then by stable pad identity.
// A raised tier belongs to its parent and never moves that footprint.
function foundationOrder(parts: readonly Foundation[]) {
	return [...parts]
		.sort((a, b) => (a.u + a.v) - (b.u + b.v) || a.u - b.u || a.pad - b.pad)
		.map((p) => p.pad);
}
