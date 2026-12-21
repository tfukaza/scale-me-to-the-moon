// The modules a player fits on a server platform from its window, and how a module turns and seats on a cell:
// In faces into the platform from the edge it stands on, a Call faces out through its wall, and R turns any other
// module a quarter turn clockwise.
import { clockwise, opposite, returnTile, tileOwners, wall, type Block, type Direction, type Grid } from '../../game/resources/module-grid';
import type { ModuleType } from '../../game/placeables/catalog';
import type { ModuleRecord } from '../../game/placeables/defs';

export interface ModuleChoice {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	/** Null lifts the module off a cell. */
	readonly block: Block | null;
}

export const platformModules: readonly ModuleChoice[] = [
	{ id: 'in', name: 'In', description: 'Takes requests in. Goes on the edge of the platform.', block: { kind: 'in', direction: 0 } },
	{ id: 'call', name: 'Call', description: 'Asks the store its cable reaches: saves a row or fetches one. Goes on the edge.',
		block: { kind: 'read', source: 'storage', direction: 3 } },
	{ id: 'belt', name: 'Belt', description: 'Carries a tray one cell on. Press R to turn it.', block: { kind: 'turn', direction: 0 } },
	{ id: 'filter', name: 'Filter', description: 'Turns matching trays aside and lets the rest go straight on.', block: { kind: 'filter', direction: 0 } },
	{ id: 'reply', name: 'Reply', description: 'Returns the receipt or copy to the crew.', block: { kind: 'reply', direction: 0 } },
	{ id: 'remove', name: 'Remove module', description: 'Lifts a module off the platform.', block: null },
];

/** True when R changes how this module sits. */
export function turns(block: Block | null) {
	return !!block && block.kind !== 'in' && block.kind !== 'read' && block.kind !== 'reply';
}

/** The module as it would sit on `cell` of a `width` × `rows` platform after `quarter` turns of R. */
export function seated(block: Block, cell: number, width: number, rows: number, quarter: number): Block {
	const size = width * rows;
	if (block.kind === 'in') {
		const inward: Direction = cell < width ? 1 : cell >= size - width ? 3 : cell % width === 0 ? 0 : 2;
		return { ...block, direction: inward };
	}
	if (block.kind === 'read') return { ...block, direction: wall(cell, width, size) ?? block.direction };
	if (!turns(block)) return block;
	return { ...block, direction: ((block.direction + ((quarter % 4) + 4) % 4) % 4) as Direction };
}

const directions: readonly ModuleRecord['direction'][] = ['right', 'down', 'left', 'up'];

/** What the floor mounts for a seated block. */
export function mounting(block: Block): { type: ModuleType; direction: ModuleRecord['direction'] } {
	return { type: block.kind, direction: directions[block.direction] };
}

/**
 * The cells a module would take if fitted on `index`: one for most modules, three for a Call (its own and the two
 * return lifts beside it). `ok` is false when it would not fit there: off the rim, or over another module.
 */
export function ghostTiles(grid: Grid, width: number, index: number, block: Block) {
	const trial = grid.slice();
	trial[index] = block;
	const owners = tileOwners(trial, width);
	if (owners) return { tiles: owners.flatMap((owner, i) => owner === index ? [i] : []), ok: true };
	const tiles = [index];
	if (block.kind === 'read') {
		const near = clockwise[block.direction];
		for (const side of [near, opposite[near]]) {
			const j = returnTile(index, block.direction, side, width);
			const beside = Math.abs((j % width) - (index % width)) + Math.abs(Math.floor(j / width) - Math.floor(index / width)) === 1;
			if (j >= 0 && j < grid.length && beside) tiles.push(j);
		}
	}
	return { tiles, ok: false };
}
