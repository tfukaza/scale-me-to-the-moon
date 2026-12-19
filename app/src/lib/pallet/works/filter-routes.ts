import { clockwise, coupling, isSplitter, neighbor, opposite, type Block, type Direction, type Grid } from '../../game/resources/module-grid';

export interface BeltRoute {
	readonly direction: Direction;
	readonly tiles: number[];
	readonly name: string;
	readonly destination: Block | 'gap' | 'blocked' | 'edge' | 'loop';
	readonly machine?: number;
	readonly badge?: number;
}

/** Inspect installed belts only. Stop at the next machine, before it makes
 * a decision. No request, timing or prediction of a successful delivery. */
export function filterRoutes(grid: Grid, width: number, index: number, callLabel: string, owners: readonly number[]): BeltRoute[] {
	const filter = grid[index];
	if (!filter || (filter.kind !== 'filter' && !isSplitter(filter))) return [];
	const inlet = opposite[filter.direction];
	const names = { read: callLabel, in: 'Intake', empty: 'Empty reply', reply: 'Reply', filter: 'Filter', pack: 'Pack',
		query: 'Query Builder', splitter: 'Splitter', merge: 'Merge' };
	function inspect(direction: Direction): BeltRoute {
		const tiles: number[] = [];
		let tile = index;
		let out = direction;
		for (;;) {
			const next = coupling(grid, width, tile, out);
			if (typeof next !== 'number') {
				const end = neighbor(tile, out, width, grid.length);
				if (end < 0) return { direction, tiles, name: 'Edge', destination: 'edge' };
				tiles.push(end);
				return next === 'backwards' || owners[end] !== end
					? { direction, tiles, name: 'Blocked', destination: 'blocked' }
					: { direction, tiles, name: 'No belt', destination: 'gap' };
			}
			if (next === index || tiles.includes(next)) return { direction, tiles, name: 'Loop', destination: 'loop' };
			tiles.push(next);
			const block = grid[next]!;
			if (block.kind !== 'turn') {
				return { direction, tiles, name: isSplitter(block) ? names.splitter : names[block.kind], machine: next, destination: block };
			}
			tile = next;
			out = block.direction;
		}
	}
	const paths = [clockwise[inlet], filter.direction, clockwise[filter.direction]].map(inspect);
	// Sharing an endpoint is valid. Only distinguish physically separate machines.
	return paths.map(path => {
		if (path.machine === undefined || !paths.some(other => other.name === path.name && other.machine !== path.machine)) return path;
		const badge = path.machine + 1;
		return { ...path, badge, name: path.name + ' #' + badge };
	});
}
