// Module layouts for server platforms that a starting floor puts down ready to serve. They are data only: the
// service runs them like any layout a player fits.
import type { BuildingRecord, CableSeat, ModuleRecord, PartConfig } from './defs';
import type { Statement } from '../resources/statement';
import { buildingDef } from './catalog';

/**
 * The plainest working layout on a `cols` × `rows` platform: the In on the near corner, belts up the left edge to a
 * Call on the back wall, and the Call's answer down a belt to the Reply. The In and the Call are where the cables
 * plug in.
 */
export function servingLayout(host: string, cols: number, rows: number, statement?: Statement): ModuleRecord[] {
	if (cols < 3 || rows < 3) throw new RangeError('A serving layout needs at least 3 × 3 cells');
	const at = moduleAt(host);
	const belts = Array.from({ length: rows - 2 }, (_, i) => at('turn', 0, i + 1, 'up'));
	return [at('read', 0, 0, 'up', statement && { statement }), ...belts, at('in', 0, rows - 1, 'up'), at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')];
}

const moduleAt = (host: string) => (type: string, col: number, row: number, direction: ModuleRecord['direction'], config?: PartConfig): ModuleRecord =>
	({ id: host + '/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });

/** Where the cables of a two-endpoint platform plug in: the saving Call on the back wall, the reading Call on the right. */
export const saveSeat: CableSeat = { side: 'v-', cell: 1 }, loadSeat: CableSeat = { side: 'u+', cell: 1 };

/**
 * A 6 × 4 platform that serves two endpoints of one table. The In on the near corner feeds a Filter set to `save`: those
 * trays turn up to a Call that inserts the row they carry, and everything else goes on to a Call that selects it.
 * Each Call's answer goes down a belt to a Reply of its own.
 */
export function endpointPlatform(id: string, u: number, v: number, save: string, table: string, level?: number): BuildingRecord {
	const at = moduleAt(id);
	return {
		id, type: 'nodejs', at: { u, v }, size: { tiles: 6, depth: 4 }, ...(level ? { settings: { level } } : {}),
		modules: [
			at('in', 0, 3, 'up'), at('turn', 0, 2, 'right'), at('filter', 1, 2, 'right', { match: save }),
			at('turn', 1, 1, 'up'), at('read', 1, 0, 'up', { statement: { verb: 'insert', table } }), at('reply', 2, 1, 'right'),
			at('turn', 2, 2, 'right'), at('turn', 3, 2, 'up'), at('turn', 3, 1, 'right'), at('turn', 4, 1, 'right'),
			at('read', 5, 1, 'right', { statement: { verb: 'select', table } }), at('reply', 4, 2, 'right'),
		],
	};
}

/** A building for a starting floor. A server platform comes with the serving layout fitted, its Call set to `statement`. */
export function building(id: string, type: string, u: number, v: number, level?: number, statement?: Statement): BuildingRecord {
	const record: BuildingRecord = { id, type, at: { u, v }, ...(level ? { settings: { level } } : {}) };
	const grid = buildingDef(type).deck;
	return grid ? { ...record, modules: servingLayout(id, grid.cols, grid.rows, statement) } : record;
}
