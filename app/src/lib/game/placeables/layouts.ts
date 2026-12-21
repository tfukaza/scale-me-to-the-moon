// Module layouts for server platforms that a starting floor puts down ready to serve. They are data only: the
// service runs them like any layout a player fits.
import type { BuildingRecord, ModuleRecord, PartConfig } from './defs';
import type { Statement } from '../resources/statement';
import { buildingDef } from './catalog';

/**
 * The plainest working layout on a `cols` × `rows` platform: the Ethernet module on the near corner, belts up the left edge to a
 * Query on the back wall, and the Query's answer down a belt to the Reply. The Ethernet module and the Query are where the cables
 * plug in.
 */
export function servingLayout(host: string, cols: number, rows: number, statement?: Statement): ModuleRecord[] {
	if (cols < 3 || rows < 3) throw new RangeError('A serving layout needs at least 3 × 3 cells');
	const at = moduleAt(host);
	const belts = Array.from({ length: rows - 2 }, (_, i) => at('turn', 0, i + 1, 'up'));
	return [at('query', 0, 0, 'up', statement && { statement }), ...belts, at('ethernet', 0, rows - 1, 'up'), at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')];
}

const moduleAt = (host: string) => (type: string, col: number, row: number, direction: ModuleRecord['direction'], config?: PartConfig): ModuleRecord =>
	({ id: host + '/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });

/** The modules the cables of two-endpoint platform `id` plug into: the saving Query on the back wall, the reading Query on the right. */
export const savePort = (id: string) => id + '/1,0', loadPort = (id: string) => id + '/5,1';

/** A one-cell Router that sends requests for `endpoint` out of its left (outlet 1) and everything else straight on (outlet 2). */
export const endpointRouter = (endpoint: string): PartConfig =>
	({ routes: { rules: [{ when: [{ field: 'endpoint', op: '=', value: endpoint }], to: ['1'] }], otherwise: ['2'] } });

/**
 * A 6 × 4 platform that serves two endpoints of one table. The Ethernet module on the near corner feeds a Router that sends `save`
 * trays up to a Query that inserts the row they carry, and everything else on to a Query that selects it.
 * Each Query's answer goes down a belt to a Reply of its own.
 */
export function endpointPlatform(id: string, u: number, v: number, save: string, table: string, level?: number): BuildingRecord {
	const at = moduleAt(id);
	return {
		id, type: 'nodejs', at: { u, v }, size: { tiles: 6, depth: 4 }, ...(level ? { settings: { level } } : {}),
		modules: [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'right'), at('router', 1, 2, 'right', endpointRouter(save)),
			at('turn', 1, 1, 'up'), at('query', 1, 0, 'up', { statement: { verb: 'insert', table } }), at('reply', 2, 1, 'right'),
			at('turn', 2, 2, 'right'), at('turn', 3, 2, 'up'), at('turn', 3, 1, 'right'), at('turn', 4, 1, 'right'),
			at('query', 5, 1, 'right', { statement: { verb: 'select', table } }), at('reply', 4, 2, 'right'),
		],
	};
}

/** A building for a starting floor. A server platform comes with the serving layout fitted, its Query set to `statement`. */
export function building(id: string, type: string, u: number, v: number, level?: number, statement?: Statement): BuildingRecord {
	const record: BuildingRecord = { id, type, at: { u, v }, ...(level ? { settings: { level } } : {}) };
	const grid = buildingDef(type).deck;
	return grid ? { ...record, modules: servingLayout(id, grid.cols, grid.rows, statement) } : record;
}
