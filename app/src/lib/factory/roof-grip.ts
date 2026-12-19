import { deckTile } from './deck-grid';

export type RoofGripAxis = 'width' | 'height';

/** Follow the open rim toward the front corner, away from center-mounted plugs. */
export function roofGripPoint(width: number, height: number, axis: RoofGripAxis) {
	return axis === 'width' ? { u: width, v: height - 0.85 } : { u: width - 0.85, v: height };
}

export const roofGripFrame = { width: 29, height: 23, x: 14, y: 10 } as const;

/** A recessed grip with three nickel ribs sits across the platform lip. */
export function paintRoofGrip(ctx: CanvasRenderingContext2D, x: number, y: number, axis: RoofGripAxis) {
	const slope = (axis === 'width' ? -1 : 1) * deckTile.y / deckTile.x;
	for (let dx = -12; dx <= 12; dx++) {
		const rim = y + Math.round(dx * slope);
		const cap = Math.abs(dx) === 12;
		ctx.fillStyle = '#151c24';
		ctx.fillRect(x + dx, rim - 3, 1, cap ? 5 : 7);
		if (cap) continue;
		ctx.fillStyle = '#b1b6b5';
		ctx.fillRect(x + dx, rim - 2, 1, 1);
		ctx.fillStyle = '#47535a';
		ctx.fillRect(x + dx, rim - 1, 1, 4);
		if (dx >= -7 && dx <= 6 && (dx + 7) % 6 < 2) {
			ctx.fillStyle = '#c4c7bb';
			ctx.fillRect(x + dx, rim, 1, 2);
		}
	}
}
