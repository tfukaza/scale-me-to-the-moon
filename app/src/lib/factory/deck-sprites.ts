// Shared with the offline repeat bake. Every 16×16 patch contains each
// finish 16 times. The mixer permutes all 256 cells before taking four bits.
export const deckTileSheet = '/machines/deck-tiles.png';
export const deckRepeatSheet = '/machines/deck-repeat.png';
export const deckShadowSheet = '/machines/deck-shadows.png';

export function deckVariant(col: number, row: number) {
	let cell = (col & 15) | ((row & 15) << 4);
	cell = ((cell ^ (cell >>> 4)) * 179) & 255;
	cell = ((cell ^ (cell >>> 3)) * 197) & 255;
	return (((cell ^ (cell >>> 4)) * 149) & 255) >>> 4;
}

// (x, y) is the top vertex. Edge bit 0 adds the east wall, bit 1 the south.
export function stampDeckTile(
	ctx: CanvasRenderingContext2D,
	image: CanvasImageSource,
	col: number,
	row: number,
	edge: number,
	x: number,
	y: number,
) {
	ctx.drawImage(image, deckVariant(col, row) * 48, edge * 42, 48, 42, Math.round(x) - 24, Math.round(y), 48, 42);
}

// Both bakes use the pad's ground center. The chassis contact already
// accounts for the height of the pedestal and its equipment tray.
export function stampShadow(
	ctx: CanvasRenderingContext2D,
	image: CanvasImageSource,
	x: number,
	y: number,
	chassis = false,
) {
	ctx.drawImage(image, chassis ? 192 : 0, 0, 192, 128, Math.round(x) - 96, Math.round(y) - 76, 192, 128);
}

/** Two-tile mounts use the same painted contact tips one tile closer. */
export function stampCompactShadow(ctx: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number) {
	const mid = Math.round(x), top = Math.round(y) - 76;
	ctx.drawImage(image, 0, 0, 72, 128, mid - 72, top, 72, 128);
	ctx.drawImage(image, 120, 0, 72, 128, mid, top, 72, 128);
}
