// Module layouts for server platforms that a starting floor puts down ready to serve. They are data only: the
// service runs them like any layout a player fits.
import type { BuildingRecord, ModuleRecord } from './defs';
import { buildingDef } from './catalog';

/**
 * The plainest working layout on a `cols` × `rows` platform: the In on the near corner, belts up the left edge to a
 * Call on the back wall, and the Call's answer down a belt to the Reply. The In and the Call are where the cables
 * plug in.
 */
export function servingLayout(host: string, cols: number, rows: number): ModuleRecord[] {
	if (cols < 3 || rows < 3) throw new RangeError('A serving layout needs at least 3 × 3 cells');
	const at = (type: string, col: number, row: number, direction: ModuleRecord['direction']): ModuleRecord =>
		({ id: host + '/' + col + ',' + row, type, cell: { col, row }, direction });
	const belts = Array.from({ length: rows - 2 }, (_, i) => at('turn', 0, i + 1, 'up'));
	return [at('read', 0, 0, 'up'), ...belts, at('in', 0, rows - 1, 'up'), at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')];
}

/** A building for a starting floor. A server platform comes with the serving layout fitted. */
export function building(id: string, type: string, u: number, v: number, level?: number): BuildingRecord {
	const record: BuildingRecord = { id, type, at: { u, v }, ...(level ? { settings: { level } } : {}) };
	const grid = buildingDef(type).deck;
	return grid ? { ...record, modules: servingLayout(id, grid.cols, grid.rows) } : record;
}
