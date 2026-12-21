// Module layouts for server platforms that a starting floor puts down ready to serve. They are data only: the
// service runs them like any layout a player fits.
import type { BuildingRecord, CableRecord, ModuleRecord, PartConfig } from './defs';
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

/** A one-cell Router that sends requests whose `field` is `value` out of its left (outlet 1) and everything else straight on (outlet 2). */
export const fieldRouter = (field: string, value: string): PartConfig =>
	({ routes: { rules: [{ when: [{ field, op: '=', value }], to: ['1'] }], otherwise: ['2'] } });
/** A Router that sends trays for `endpoint` out of its left side and the rest straight on. */
export const endpointRouter = (endpoint: string) => fieldRouter('endpoint', endpoint);
/** A Router that sends trays whose last query missed its key out of its left side, and other failures straight on. */
export const missRouter = () => fieldRouter('result', 'miss');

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

/**
 * A 7 × 4 platform that reads through a cache, cache-aside. The Ethernet module feeds a Query that asks the cache; a hit
 * goes down to the Reply, the same walk as the plain serving layout's. A miss leaves by the failed lift into a Router
 * that sends misses on to a Query that asks the database and then to a Query that keeps the row in the cache, and into a
 * second Reply beside it. Any other failure goes on to a Reply too, which has nothing to send. Unset, each Query fetches
 * for an empty tray and keeps the row of a loaded one; `table` sets them to SELECT, SELECT and UPSERT.
 */
export function cacheAsidePlatform(id: string, u: number, v: number, level?: number, table?: string): BuildingRecord {
	const at = moduleAt(id);
	const asks = (verb: Statement['verb']) => table ? { statement: { verb, table } } : undefined;
	return {
		id, type: 'nodejs', at: { u, v }, size: { tiles: 7, depth: 4 }, ...(level ? { settings: { level } } : {}),
		modules: [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('query', 0, 0, 'up', asks('select')),
			at('turn', 1, 1, 'down'), at('reply', 1, 2, 'down'),
			at('router', 2, 1, 'down', missRouter()), at('turn', 3, 1, 'up'), at('query', 3, 0, 'up', asks('select')),
			at('turn', 4, 1, 'right'), at('turn', 5, 1, 'right'), at('query', 6, 1, 'right', asks('apply')),
			at('reply', 5, 2, 'left'), at('turn', 5, 3, 'up'), at('turn', 2, 2, 'left'),
		],
	};
}

/** The Queries of cache-aside platform `id`: the one that asks the cache, the one that asks the database, the one that fills the cache. */
export const cacheAsidePorts = (id: string) => ({ look: id + '/0,0', fetch: id + '/3,0', keep: id + '/6,1' });

/** The three cables of cache-aside platform `id`, each from its own Query, to `cache` and `db`. */
export function cacheAsideCables(id: string, cache: string, db: string): Omit<CableRecord, 'id'>[] {
	const { look, fetch, keep } = cacheAsidePorts(id);
	return [{ type: 'cable', from: id, to: cache, ports: { from: look } }, { type: 'cable', from: id, to: db, ports: { from: fetch } },
		{ type: 'cable', from: id, to: cache, ports: { from: keep } }];
}
