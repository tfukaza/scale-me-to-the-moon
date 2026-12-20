// The bridge from a floor of placeables to the board the live engine runs. A building becomes the machine its
// catalog type runs as, a platform's roof modules become that machine's program, and a cable becomes a connection
// laid in the direction the engine sends requests. Nothing here reads a level: the same floor runs the same way
// wherever it appears.
import type { Floor } from '../placeables/floor';
import { Platform, type Building, type Module } from '../placeables/entities';
import type { Role } from '../placeables/defs';
import { identifyInstallations, tileSize, compatible, type Board, type Kind, type Machine } from '../../factory/topology';
import type { Block, Direction, Grid } from '../resources/module-grid';

/** The engine kind of a building that its catalog entry does not sell: what its role does on a request path. */
const roleKinds: Partial<Record<Role, Kind>> = {
	client: 'client', app: 'app', worker: 'app', store: 'primary', cache: 'cache', replica: 'replica', queue: 'broker',
};

/** The engine kind a building runs as, or undefined for one that takes no part in requests (a cron, an instrument). */
export function engineKindOf(building: Pick<Building, 'def' | 'role'>): Kind | undefined {
	if (building.def.instrument) return;
	return building.def.shop?.kind ?? roleKinds[building.role];
}

/** Module-grid directions run clockwise from the right. */
const directionOf: Record<Module['direction'], Direction> = { right: 0, down: 1, left: 2, up: 3 };

/** A platform's roof as a module grid, row by row from the back-left cell. Only the ground storey runs. */
export function roofProgram(platform: Platform): { grid: Grid; width: number } {
	const { cols, rows } = platform.grid;
	const grid: (Block | null)[] = Array(cols * rows).fill(null);
	for (const m of platform.roof) {
		if ((m.cell.storey ?? 0) !== 0) continue;
		grid[m.cell.row * cols + m.cell.col] = { kind: m.type as Block['kind'], direction: directionOf[m.direction] };
	}
	return { grid, width: cols };
}

/** The machine a building runs as, or undefined when it takes no part in requests. */
/** How long a tier the scaler asks for takes to come online, when the level does not say. */
export const defaultScaleWarmMs = 300;

/** A building's machine. Its `level` setting is its tier; an `autoscale` setting above it is the most the scaler may add up to. */
export function machineOf(building: Building, scaleWarmMs = defaultScaleWarmMs): Machine | undefined {
	const kind = engineKindOf(building);
	if (!kind) return;
	const machine: Machine = {
		id: building.id, kind, label: building.def.name,
		x: building.at.u * tileSize, y: building.at.v * tileSize,
		level: building.setting('level', 1),
	};
	const max = building.setting('autoscale', 0);
	if (max > machine.level) machine.autoscale = { min: machine.level, max, warmMs: scaleWarmMs };
	const cacheMode = building.def.shop?.cacheMode;
	if (cacheMode) machine.cacheMode = cacheMode;
	if (building instanceof Platform && building.roof.length) machine.program = { ...roofProgram(building), traces: [] };
	return machine;
}

/** The direction the engine sends requests over a cable between two machines, or undefined when neither feeds the other. */
export function requestDirection(a: Pick<Machine, 'id' | 'kind'>, b: Pick<Machine, 'id' | 'kind'>): [string, string] | undefined {
	if (compatible(a.kind, b.kind)) return [a.id, b.id];
	if (compatible(b.kind, a.kind)) return [b.id, a.id];
}

/** The board a floor runs as. Cables between machines that cannot exchange requests carry nothing and are left out. */
export function boardOf(floor: Floor, profile: Pick<Board, 'copies'> = {}, scaleWarmMs = defaultScaleWarmMs): Board {
	const nodes: Machine[] = [];
	const byId = new Map<string, Machine>();
	for (const building of floor.buildings()) {
		const machine = machineOf(building, scaleWarmMs);
		if (!machine) continue;
		nodes.push(machine);
		byId.set(machine.id, machine);
	}
	// Reads go to the replicas that hold the row; the writer answers the rest and every edit.
	const board: Board = { nodes, links: [], authorPrimary: true, replicaShare: 100, ...profile };
	for (const cable of floor.cables()) {
		const a = byId.get(cable.from.id), b = byId.get(cable.to.id);
		const direction = a && b && requestDirection(a, b);
		if (!direction) continue;
		if (board.links.some(([x, y]) => x === direction[0] && y === direction[1])) continue;
		board.links.push(cable.reply ? [direction[0], direction[1], cable.id, cable.reply] : [direction[0], direction[1], cable.id]);
		const target = byId.get(direction[1])!;
		if (target.kind === 'replica' && byId.get(direction[0])!.kind === 'primary') {
			target.sourceId = direction[0];
			target.replicationCable = true;
		}
	}
	identifyInstallations(board);
	return board;
}

