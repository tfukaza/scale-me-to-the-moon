// The bridge from a floor of placeables to the board the live engine runs. A building becomes the machine its
// catalog type runs as, a platform's modules become that machine's program, and a cable becomes a connection
// laid in the direction the engine sends requests. Nothing here reads a level: the same floor runs the same way
// wherever it appears.
import type { Floor } from '../placeables/floor';
import { moduleCells, Platform, type Building, type Module } from '../placeables/entities';
import type { Role } from '../placeables/defs';
import { cableLive, portOf } from '../placeables/ports';
import { identifyInstallations, tileSize, compatible, type Board, type Kind, type Machine } from '../service/topology';
import { defaultCachePolicy } from '../service/cache-policy';
import type { Block, Direction, Grid } from '../resources/module-grid';

/** The engine kind of a building that its catalog entry does not sell: what its role does on a request path. */
const roleKinds: Partial<Record<Role, Kind>> = {
	client: 'client', app: 'app', worker: 'app', store: 'primary', cache: 'cache', queue: 'broker',
};

/** The engine kind a building runs as, or undefined for one that takes no part in requests (a cron, an instrument). */
export function engineKindOf(building: Pick<Building, 'def' | 'role'>): Kind | undefined {
	if (building.def.instrument) return;
	return building.def.shop?.kind ?? roleKinds[building.role];
}

/** Module-grid directions run clockwise from the right. */
const directionOf: Record<Module['direction'], Direction> = { right: 0, down: 1, left: 2, up: 3 };

/** A platform's modules as a grid, row by row from the back-left cell. Only the ground storey runs. */
export function moduleProgram(platform: Platform): { grid: Grid; width: number } {
	const { cols, rows } = platform.grid;
	const grid: (Block | null)[] = Array(cols * rows).fill(null);
	for (const m of platform.modules) {
		if ((m.cell.storey ?? 0) !== 0) continue;
		const block: Block = { kind: m.type as Block['kind'], direction: directionOf[m.direction] };
		// A Query set to a statement asks its store that.
		if (m.type === 'query' && m.config?.statement) block.statement = m.config.statement;
		if (m.type === 'query' && m.config?.page) block.page = true;
		if (m.type === 'router') {
			// A Router lays one segment on each cell of its strip; the first carries its rules.
			const cells = moduleCells(m);
			cells.forEach((cell, segment) => {
				if (cell.col >= 0 && cell.row >= 0 && cell.col < cols && cell.row < rows)
					grid[cell.row * cols + cell.col] = { ...block, segment, length: cells.length, ...(!segment && m.config?.routes ? { routes: m.config.routes } : {}) };
			});
			continue;
		}
		grid[m.cell.row * cols + m.cell.col] = block;
	}
	return { grid, width: cols };
}

/** The machine a building runs as, or undefined when it takes no part in requests. */
/** How long a tier the scaler asks for takes to come online, when the level does not say. */
export const defaultScaleWarmMs = 300;

/** A building's machine. Its `level` setting is its tier; an `autoscale` setting above it is the most the scaler may add up to. */
export function machineOf(building: Building, scaleWarmMs = defaultScaleWarmMs, tables?: Board['tables']): Machine | undefined {
	const kind = engineKindOf(building);
	if (!kind) return;
	const machine: Machine = {
		id: building.id, kind, label: building.def.name,
		x: building.at.u * tileSize, y: building.at.v * tileSize,
		level: building.setting('level', 1),
	};
	const max = building.setting('autoscale', 0);
	if (max > machine.level) machine.autoscale = { min: machine.level, max, warmMs: scaleWarmMs };
	if (building.setting('spot')) machine.spot = true;
	if (kind === 'client' && building.settings.has('weight')) machine.weight = building.setting('weight');
	if (kind === 'broker') {
		const capacity = building.setting('capacity'), deliveries = building.setting('deliveries'), retryMs = building.setting('retryMs');
		if (capacity || deliveries || retryMs) machine.queue = {
			...(capacity ? { capacity } : {}), ...(deliveries ? { deliveries } : {}), ...(retryMs ? { retryMs } : {}),
		};
	}
	if (building instanceof Platform && building.settings.has('poolSize')) machine.poolSize = building.setting('poolSize');
	if (building.def.postgres) {
		machine.postgres = true;
		if (building.settings.has('maxConnections')) machine.maxConnections = building.setting('maxConnections');
	}
	if (kind === 'primary') {
		if (building.def.storeModel) machine.storeModel = building.def.storeModel;
		if (building.config?.store) machine.storeConfig = building.config.store;
		if (building.setting('emptyStore')) machine.emptyStore = true;
		// A setting named `index:<column>` is an index on that column.
		const indexes: string[] = [];
		for (const [key, value] of building.settings) if (value && key.startsWith('index:')) indexes.push(key.slice(6));
		if (indexes.length) machine.indexes = indexes.sort();
		if (building.setting('shard')) machine.shard = true;
		// Each database holds one of the floor's tables: the first unless its `table` setting counts to another.
		const table = tables?.[building.setting('table', 0)];
		if (table) machine.table = table.name;
		if (building.setting('readOnly')) machine.readOnly = true;
	}
	// A trigger snapshots unless its `snapshot` setting is 0; a cron sends what it is set to every `every` seconds.
	const job = { ...(building.config?.endpoint !== undefined ? { endpoint: building.config.endpoint } : {}),
		...(building.config?.statement ? { statement: building.config.statement } : {}) };
	if (kind === 'trigger') {
		if (building.setting('snapshot', 1)) machine.snapshot = true;
		machine.trigger = { ...job, above: Math.max(1, building.setting('above', 10)), ...(building.config?.on ? { on: building.config.on } : {}) };
	}
	// A Router building and a data router send each request by their rules. A load balancer takes every one in turn.
	if ((kind === 'router' || kind === 'datarouter') && building.config?.routes) machine.routes = building.config.routes;
	if (kind === 'cron') machine.cron = { every: Math.max(1, building.setting('every', 1)), ...job };
	// A cache keeps copies for `ttl` seconds, and `entries` of them at most.
	if (kind === 'cache' && (building.setting('ttl') || building.setting('entries')))
		machine.cachePolicy = { ttl: building.setting('ttl') || defaultCachePolicy.ttl, entries: building.setting('entries') || defaultCachePolicy.entries };
	// A server platform always runs its modules, so one with none has no In and serves nothing.
	// It stacks `storeys` decks of them, each running its own trays.
	if (building instanceof Platform)
		machine.program = { ...moduleProgram(building), traces: [], ...(building.storeys > 1 ? { storeys: building.storeys } : {}) };
	return machine;
}

/** The direction the engine sends requests over a cable between two machines, or undefined when neither feeds the other. */
export function requestDirection(a: Pick<Machine, 'id' | 'kind'>, b: Pick<Machine, 'id' | 'kind'>): [string, string] | undefined {
	if (compatible(a.kind, b.kind)) return [a.id, b.id];
	// A cable into a trigger reports events from the building it comes from.
	if (b.kind === 'trigger') return [a.id, b.id];
	if (compatible(b.kind, a.kind)) return [b.id, a.id];
}

/**
 * Records where the cables of platform `machine` on `floor` plug in: on each Query, the machines its cables reach, so
 * it asks only there; and for each machine cabled to one of its Ethernet modules, that module's cell, where the
 * machine's requests come in.
 */
export function plugPorts(machine: Machine, floor: Floor) {
	const platform = floor.get(machine.id);
	if (!(platform instanceof Platform) || !machine.program) return;
	const { grid } = machine.program, intakes: Record<string, number> = {};
	for (const cable of floor.cables()) {
		if ((cable.from !== platform && cable.to !== platform) || !cableLive(cable)) continue;
		const port = portOf(cable, platform);
		if (!port) continue;
		const index = port.cell.row * platform.grid.cols + port.cell.col;
		if (port.type === 'ethernet') {
			intakes[cable.from.id] ??= index;
			continue;
		}
		const kind = engineKindOf(cable.to), block = grid[index];
		if (block && kind && compatible(machine.kind, kind) && !block.to?.includes(cable.to.id)) block.to = [...(block.to ?? []), cable.to.id];
	}
	machine.program = { ...machine.program, intakes };
}

/** The board a floor runs as. Cables between machines that cannot exchange requests carry nothing and are left out. */
export function boardOf(floor: Floor, profile: Pick<Board, 'tables' | 'users'> = {}, scaleWarmMs = defaultScaleWarmMs): Board {
	const nodes: Machine[] = [];
	const byId = new Map<string, Machine>();
	for (const building of floor.buildings()) {
		const machine = machineOf(building, scaleWarmMs, profile.tables);
		if (!machine) continue;
		nodes.push(machine);
		byId.set(machine.id, machine);
	}
	for (const machine of nodes) plugPorts(machine, floor);
	const board: Board = { nodes, links: [], authorPrimary: true, ...profile };
	for (const cable of floor.cables()) {
		const a = byId.get(cable.from.id), b = byId.get(cable.to.id);
		// On a server platform a cable is a module's connector: without its In or Query it carries nothing.
		const direction = a && b && cableLive(cable) && requestDirection(a, b);
		if (!direction) continue;
		if (board.links.some(([x, y]) => x === direction[0] && y === direction[1])) continue;
		board.links.push(cable.reply ? [direction[0], direction[1], cable.id, cable.reply] : [direction[0], direction[1], cable.id]);
	}
	identifyInstallations(board);
	return board;
}

