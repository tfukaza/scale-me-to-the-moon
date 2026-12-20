import { tileOwners, type Block, type Direction, type Grid } from './module-grid';

export const roofWidth = 4;
export const roofTiles = roofWidth * roofWidth;

export interface RoofSize {
	readonly width: number;
	readonly height: number;
}
export const defaultRoof: RoofSize = { width: roofWidth, height: roofWidth };
export const roofMin = 3;
export function validRoof({ width, height }: RoofSize) {
	return Number.isSafeInteger(width) && width >= roofMin && Number.isSafeInteger(height) && height >= roofMin
		&& Number.isSafeInteger(width * height);
}

/** Keep the back and left edges fixed in world space. A resize keeps every
 * fitting and its direction, or returns the socket that would be stranded. */
export function resizeProgram(grid: Grid, from: RoofSize, to: RoofSize): Grid | number {
	const resized: (Block | null)[] = Array(to.width * to.height).fill(null);
	for (let i = 0; i < grid.length; i++) {
		const block = grid[i];
		if (!block) continue;
		const x = i % from.width, y = Math.floor(i / from.width);
		if (x >= to.width || y >= to.height) return i;
		resized[y * to.width + x] = block;
	}
	// A change of width or height can turn an old wall into an interior
	// row. Use the same footprint validation as the editor and engine.
	if (tileOwners(resized, to.width)) return resized;
	// Locate the offending machine for the player. A Call's two return
	// wells are occupied even if their entries in the grid are null.
	for (const [i, block] of grid.entries()) {
		if (block?.kind !== 'in' && block?.kind !== 'read') continue;
		const one: (Block | null)[] = Array(resized.length).fill(null);
		one[Math.floor(i / from.width) * to.width + i % from.width] = block;
		if (!tileOwners(one, to.width)) return i;
	}
	// Contraction can also change which wall owns a corner.
	return grid.findIndex(block => block?.kind === 'read' || block?.kind === 'in');
}

export const reply: Block = { kind: 'reply', direction: 0 };
export function belt(direction: Direction): Block { return { kind: 'turn', direction }; }
export const intake: Block = { kind: 'in', direction: 3 };
export const origin: Block = { kind: 'read', direction: 3, source: 'storage' };

export function roofGrid(tiles: Record<number, Block>, size = defaultRoof): Grid {
	const area = size.width * size.height;
	if (!validRoof(size) || Object.keys(tiles).some(key => !Number.isInteger(+key) || +key < 0 || +key >= area))
		throw new RangeError('Module lies outside the platform');
	const grid = Array.from({ length: area }, (_, i) => tiles[i] ?? null);
	if (!tileOwners(grid, size.width)) throw new Error('Overlapping edge machines');
	return grid;
}

// One shared, editable starting circuit. A cache miss takes the short
// transverse belt to the second Call. Either storage outcome can reply.
// Storage bindings are supplied by the application, never by a level ID.
export function lookupGrid(source: string, cache?: string, openReturn = false, size = defaultRoof): Grid {
	const { width, height } = size;
	const cacheSource = width >= 4 && height >= 4 ? cache : undefined;
	const cells: Record<number, Block> = {
		0: { ...origin, source: cacheSource ?? source }, [width]: intake,
	};
	if (!openReturn) cells[width + 1] = reply;
	if (cacheSource) {
		for (let col = 2; col < width - 1; col++) cells[width + col] = belt(0);
		cells[width * 2 - 1] = { kind: 'read', direction: 0, source };
		cells[width * 3 - 2] = cells[width * 4 - 2] = reply;
	} else cells[width + 2] = reply;
	return Array.from({ length: width * height }, (_, i) => cells[i] ?? null);
}

// One inlet on the back wall. Both return wells lead back into the shop.
export function lane(call: Block = origin) {
	return roofGrid({ 0: call, 4: intake, 5: reply, 6: reply });
}

// The first Call sends both outcomes to Reply 7, freeing the transverse
// belt for the second Call. A split return can instead use it for fallback.
export function fork(filter: Block, upper: Block, lower: Block, fallback = false) {
	return roofGrid({
		1: { ...upper, direction: 3, found: 2, miss: fallback ? 0 : 2 },
		4: { kind: 'in', direction: 0 }, 5: filter, 6: belt(1), 7: reply,
		8: reply, 9: reply, 10: belt(1),
		14: { ...lower, direction: 1, found: 2, miss: 0 },
	});
}
