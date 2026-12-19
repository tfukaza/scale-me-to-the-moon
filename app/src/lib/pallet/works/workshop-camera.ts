import { floorAspectRatio, project, unproject } from '../../factory/isometric';
import { tileSize } from '../../factory/topology';
import type { Point } from '../../game/polyline';
import type { Board } from '../scene';
import { backToFront, type WorldSprite } from './sprite-depth';
import { groundOffset, halfTile } from '../../factory/deck-grid';

/** Deck axes are measured in tiles. Height is measured in native art pixels. */
export interface WorldPoint {
	readonly u: number;
	readonly v: number;
	readonly z: number;
}

export interface Foundation extends WorldPoint {
	readonly pad: number;
	/** Width in whole tiles. Square bases can omit depth. */
	readonly tiles: number;
	readonly depth?: number;
}

interface Bounds { readonly left: number; readonly top: number }
export { groundOffset, halfTile };
export const machinePivot = { x: 0, y: groundOffset } as const;
const zero = project({ x: 0, y: 0 });
// Advancing one whole tile along both axes leaves x fixed and raises
// the viewing ray by four projected half steps.
const rayRise = 4 * halfTile.y;

function native(p: Point, pivot?: Point) {
	// The inverse of a saved half step can fall a few ulps below a tie.
	return {
		x: Math.round(p.x + (pivot?.x ?? 0) + 1e-8),
		y: Math.round(p.y + (pivot?.y ?? 0) + 1e-8),
	};
}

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

	/** Snap opposite corners, not just the center. Odd widths put the
	 * center on a half step. A mixed bank can share one tile lattice.
	 * At a tie, keep the nearest column and leave room for the roof. */
	foundation(anchor: Point, tiles: number, depth = tiles, minY = 0) {
		const target = this.feet(anchor);
		const col = target.u - target.v - (tiles - depth) / 2;
		const across = (col > 0 ? -Math.round(-col) : Math.round(col)) + (tiles - depth) / 2;
		const row = (target.u + target.v - across - depth) / 2;
		const v = Math.round(row) + depth / 2;
		const foot = { u: across + v, v, z: 0 };
		const lift = Math.ceil((minY - this.anchor(foot).y) / rayRise);
		return lift > 0 ? atOffset(foot, lift, lift, 0) : foot;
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

	/** A bare mounting point has no art offset. Compose the parent and
	 * all local offsets in world space before snapping the final point. */
	pixel(position: WorldPoint, pivot?: Point): Point {
		return native(this.project(position), pivot);
	}

	anchor(position: WorldPoint): Point {
		return this.pixel(position, machinePivot);
	}

	/** The same projected crop as stamp(), relative to a CSS target.
	 * Retain the fractional remainder when the parent label was rounded. */
	frameOffset(anchor: Point, frame: readonly number[], left: number, top: number) {
		return {
			x: (anchor.x + frame[4]) * this.unit - left,
			y: (anchor.y + frame[5] - groundOffset) * this.unit - top,
		};
	}

	/** Static geometry is prepared once per layout. Canvas paints this
	 * order and the matching DOM clips expose the last solid surface. */
	sprites<T extends WorldSprite>(parts: readonly T[]) {
		return backToFront(parts, rayRise).map((part) => {
			const p = this.project(part.at);
			const foot = native(p);
			return { part, foot, anchor: part.pivot ? native(p, part.pivot) : foot };
		});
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
		const feet = new Array<Point>(parts.length);
		const sprites = parts.map((part) => {
			if (!Number.isInteger(part.pad) || part.pad < 0 || part.pad >= parts.length || bases[part.pad])
				throw new RangeError('Expected one foundation per pad');
			bases[part.pad] = part;
			return {
				id: part.pad, at: part, pivot: machinePivot,
				footprint: { width: part.tiles, depth: part.depth ?? part.tiles },
			};
		});
		const order = this.sprites(sprites).map(({ part, anchor, foot }) => {
			positions[part.id] = anchor;
			feet[part.id] = foot;
			return part.id;
		});
		return { camera: this, bases, positions, feet, order };
	}

	plate(position: WorldPoint, radius: number) {
		const { x, y } = this.pixel(position);
		return {
			x, y, radius, rise: Math.round(radius * floorAspectRatio),
			left: x * this.unit, top: y * this.unit,
		};
	}
}
