// The modules a player fits on a server platform from its window, and how a module turns and seats on a cell:
// Ethernet faces into the platform from the edge it stands on, a Query faces out through its wall, and R turns any other
// module a quarter turn clockwise.
import { clockwise, opposite, perimeter, returnTile, routerCells, tileOwners, wall, type Block, type Direction, type Grid } from '../../game/resources/module-grid';
import type { ModuleType } from '../../game/placeables/catalog';
import type { ModuleRecord, PlaneRecord } from '../../game/placeables/defs';
import { moduleCells, type Module, type Platform } from '../../game/placeables/entities';
import { connectorType, seatCell } from '../../game/placeables/ports';
import { moduleProgram } from '../../game/live/floor-board';
import { edgeSeat } from '../cable/cable';

export interface ModuleChoice {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	/** Null lifts the module off a cell. */
	readonly block: Block | null;
}

export const platformModules: readonly ModuleChoice[] = [
	{ id: 'ethernet', name: 'Ethernet', description: 'Takes requests in from the cable plugged into it. Goes on the edge of the platform.', block: { kind: 'ethernet', direction: 0 } },
	{ id: 'query', name: 'Query', description: 'Asks the store its cable reaches: saves a row or fetches one. Goes on the edge.',
		block: { kind: 'query', source: 'storage', direction: 3 } },
	{ id: 'belt', name: 'Belt', description: 'Carries a tray one cell on. Press R to turn it.', block: { kind: 'turn', direction: 0 } },
	{ id: 'router', name: 'Router', description: 'Sends each tray out of one of its outlets, by its rules or in turn. Drag its far end to give it more outlets. Press R to turn it.', block: { kind: 'router', direction: 0 } },
	{ id: 'reply', name: 'Reply', description: 'Returns the receipt or copy to the crew.', block: { kind: 'reply', direction: 0 } },
	{ id: 'remove', name: 'Remove module', description: 'Lifts a module off the platform.', block: null },
];

/** True when R changes how this module sits. */
export function turns(block: Block | null) {
	return !!block && block.kind !== 'ethernet' && block.kind !== 'query' && block.kind !== 'reply';
}

/** The module as it would sit on `cell` of a `width` × `rows` platform after `quarter` turns of R. */
export function seated(block: Block, cell: number, width: number, rows: number, quarter: number): Block {
	const size = width * rows;
	if (block.kind === 'ethernet') {
		const inward: Direction = cell < width ? 1 : cell >= size - width ? 3 : cell % width === 0 ? 0 : 2;
		return { ...block, direction: inward };
	}
	if (block.kind === 'query') return { ...block, direction: wall(cell, width, size) ?? block.direction };
	if (!turns(block)) return block;
	return { ...block, direction: ((block.direction + ((quarter % 4) + 4) % 4) % 4) as Direction };
}

const directions: readonly ModuleRecord['direction'][] = ['right', 'down', 'left', 'up'];

/** What the floor mounts for a seated block. */
export function mounting(block: Block): { type: ModuleType; direction: ModuleRecord['direction'] } {
	return { type: block.kind, direction: directions[block.direction] };
}

/** The cells a module laid from `index` stands on: a Router's whole strip, as `moduleProgram` lays it, or its one cell. */
export function stripOf(grid: Grid, width: number, index: number, block: Block) {
	return block.kind === 'router' ? routerCells(index, block.direction, Math.max(1, block.length ?? 1), width, grid.length) : [index];
}

/** `grid` with `block` laid from cell `index`: a Router as one segment on each cell of its strip, the first with its rules. */
function laid(grid: Grid, index: number, block: Block, strip: readonly number[]) {
	const trial = grid.slice();
	if (block.kind !== 'router') trial[index] = block;
	else strip.forEach((cell, segment) => {
		const { routes, ...rest } = block;
		trial[cell] = { ...rest, segment, length: strip.length, ...(!segment && routes ? { routes } : {}) };
	});
	return trial;
}

/**
 * The cells a module would take if fitted on `index`: one for most modules, three for a Query (its own and the two
 * return lifts beside it), a Router's strip. `trial` is the grid with it fitted. `ok` is false when it would not fit
 * there: off the rim, or over another module.
 */
export function ghostTiles(grid: Grid, width: number, index: number, block: Block) {
	const strip = stripOf(grid, width, index, block);
	const trial = laid(grid, index, block, strip ?? [index]);
	if (!strip) return { tiles: [index], trial, ok: false };
	const owners = tileOwners(trial, width);
	const free = strip.every((cell, k) => !k || !grid[cell]);
	if (owners) return { tiles: owners.flatMap((owner, i) => owner === index || strip.includes(owner) ? [i] : []), trial, ok: free };
	const tiles = [...strip];
	if (block.kind === 'query') {
		const near = clockwise[block.direction];
		for (const side of [near, opposite[near]]) {
			const j = returnTile(index, block.direction, side, width);
			const beside = Math.abs((j % width) - (index % width)) + Math.abs(Math.floor(j / width) - Math.floor(index / width)) === 1;
			if (j >= 0 && j < grid.length && beside) tiles.push(j);
		}
	}
	return { tiles, trial, ok: false };
}

/**
 * Where a cable plugs in at server platform `platform`: an existing connector, or one to fit for it. A cable coming in
 * plugs into an Ethernet module, one going out into a Query. `at` is a point on the platform's raised deck, such as
 * where the player pulled the cable from or let it go: the cable plugs into the connector of its kind within a tile of
 * it; else, on an edge cell, into one fitted there (a Query needs its two return wells to fit beside it); else, inside
 * the deck, into the nearest connector of its kind. Without a point (`pointed` false, `at` the other end), the nearest
 * connector of its kind takes it, or one fitted on the edge facing `at`.
 */
export type PortPlan =
	| { readonly module: Module }
	| { readonly fit: { readonly type: 'ethernet' | 'query'; readonly cell: { readonly col: number; readonly row: number };
		readonly direction: ModuleRecord['direction']; readonly block: Block; readonly index: number } }
	| { readonly refused: string };
export function portPlan(platform: Platform, incoming: boolean, at: PlaneRecord, pointed = true): PortPlan {
	const { cols, rows } = platform.grid;
	const type = connectorType(incoming);
	let near: Module | undefined, best = Infinity;
	for (const m of platform.modules) {
		if (m.type !== type || m.cell.storey) continue;
		const p = platform.cellPosition(m.cell), d = Math.hypot(p.u - at.u, p.v - at.v);
		if (d < best) { near = m; best = d; }
	}
	const { col, row } = seatCell(platform, edgeSeat(platform, at));
	const edge = platform.cellPosition({ col, row });
	const onEdge = pointed && Math.max(Math.abs(edge.u - at.u), Math.abs(edge.v - at.v)) <= 0.5;
	if (near && (best <= 1 || !onEdge)) return { module: near };
	const index = row * cols + col;
	if (platform.modules.some(m => !m.cell.storey && moduleCells(m).some(c => c.col === col && c.row === row)))
		return { refused: 'Another module stands on that edge cell.' };
	const block = seated({ kind: type, direction: 0, ...(incoming ? {} : { source: 'storage' }) }, index, cols, rows, 0);
	if (!ghostTiles(moduleProgram(platform).grid, cols, index, block).ok)
		return { refused: 'A Query does not fit on that edge cell: its two return wells need the cells beside it, along the edge.' };
	return { fit: { type, cell: { col, row }, direction: mounting(block).direction, block, index } };
}

/**
 * The module on cell `from` of a platform's grid, carried to cell `to` and turned `quarter` times by R: how it would
 * sit, the cells it would take, and why it cannot go there, if it cannot. An Ethernet module or a Query goes on the
 * edge and faces from it; the module's own cell counts as free while it is carried.
 */
export function carried(grid: Grid, width: number, from: number, to: number, quarter: number) {
	const block = grid[from];
	if (!block) return;
	const rest = grid.slice();
	for (const cell of stripOf(grid, width, from, block) ?? [from]) rest[cell] = null;
	const size = grid.length, seat = seated(block, to, width, size / width, quarter);
	const { tiles, trial, ok } = ghostTiles(rest, width, to, seat);
	const reason = rest[to] ? 'Another module stands on that cell.'
		: block.kind === 'ethernet' && !perimeter(to, width, size) ? 'An Ethernet module goes on the edge of the platform.'
		: block.kind === 'query' && wall(to, width, size) === undefined ? 'A Query goes on the edge, with room for its two return wells beside it.'
		: !ok ? 'It does not fit there.' : undefined;
	return { seat, tiles, trial, reason };
}
