// The modules a player can fit on a server platform from its window, and
// how a module turns and seats on a cell. The same rules as the platform
// view: In faces into the platform, a Call faces out through its wall, and
// R turns any other module a quarter turn clockwise.
import { wall, type Block, type Direction, type Grid } from '../../game/resources/module-grid';
import type { RoofOptions } from './roof-program';

export interface ModuleChoice {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	/** Null removes the module on a cell. */
	readonly block: Block | null;
}

export function platformModules(options?: RoofOptions): ModuleChoice[] {
	return [
		{ id: 'in', name: 'In', description: 'Takes requests in. Goes on the edge of the platform.', block: { kind: 'in', direction: 0 } },
		{ id: 'call', name: 'Call', description: 'Loaded trays save, empty trays fetch a copy. Goes on the edge.',
			block: { kind: 'read', source: 'storage', direction: 3 } },
		options?.pack
			? { id: 'pack', name: 'Pack', description: 'Joins rows. Save receipts pass through.', block: { kind: 'pack', direction: 0 } }
			: { id: 'filter', name: 'Filter', description: 'Sends loaded and empty trays down different belts.', block: { kind: 'filter', direction: 0 } },
		{ id: 'belt', name: 'Belt', description: 'Carries a tray one cell on. Press R to turn it.', block: { kind: 'turn', direction: 0 } },
		{ id: 'reply', name: 'Reply', description: 'Returns the receipt or copy to the crew.', block: { kind: 'reply', direction: 0 } },
		{ id: 'remove', name: 'Remove module', description: 'Lift a module off the platform.', block: null },
	];
}

/** True when R changes how this module sits. */
export function turns(block: Block | null) {
	return !!block && block.kind !== 'in' && block.kind !== 'read' && block.kind !== 'reply';
}

const turn = (d: Direction | undefined, by: number) => (d === undefined ? undefined : ((d + by) % 4) as Direction);

/** The module as it would sit on this cell after `quarter` turns of R. */
export function seated(block: Block, cell: number, width: number, grid: Grid, quarter: number): Block {
	const size = grid.length;
	if (block.kind === 'in') {
		// Face into the platform from the edge the In stands on.
		const inward: Direction = cell < width ? 1 : cell >= size - width ? 3 : cell % width === 0 ? 0 : 2;
		return { ...block, direction: inward };
	}
	if (block.kind === 'read') return { ...block, direction: wall(cell, width, size) ?? block.direction };
	if (!turns(block)) return block;
	const by = ((quarter % 4) + 4) % 4;
	return { ...block, direction: turn(block.direction, by)!, found: turn(block.found, by), miss: turn(block.miss, by) };
}

