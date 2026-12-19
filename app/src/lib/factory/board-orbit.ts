import { polylineLength, type Point } from '../game/polyline';
import type { Direction, Grid, Trace } from '../game/resources/module-grid';
import type { ProgramTrace } from '../pallet/works/roof-program';
import type { OpenRoof } from './open-roof';
import { project, rimSides, unproject } from './isometric';
import type { FabricFlight, fabricFloor } from './fabric-floor';
import type { Board, CableRims, Connection, Machine, PlatformBounds } from './topology';

export function turnDirection(direction: Direction, turn: Direction): Direction {
	return ((direction + turn) % 4) as Direction;
}

export function turnPoint(p: Point, turn: Direction): Point {
	switch (turn) {
		case 0: return p;
		case 1: return { x: -p.y, y: p.x };
		case 2: return { x: -p.x, y: -p.y };
		case 3: return { x: p.y, y: -p.x };
	}
}

export const reverseTurn = (turn: Direction) => ((4 - turn) % 4) as Direction;
export const turnProjection = (p: Point, turn: Direction) => turn ? project(turnPoint(unproject(p), turn)) : p;

export function turnBounds<T extends PlatformBounds>(bounds: T, turn: Direction): T {
	const a = turnPoint(bounds, turn);
	const b = turnPoint({ x: bounds.x + bounds.width, y: bounds.y + bounds.height }, turn);
	return { ...bounds, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

export function turnSide(side: (typeof rimSides)[number], turn: Direction) {
	return rimSides[(rimSides.indexOf(side) + turn) % 4];
}

export function turnRims(rims: CableRims | undefined, turn: Direction): CableRims | undefined {
	if (!rims || !turn) return rims;
	return Object.fromEntries(Object.entries(rims).map(([id, port]) => {
		if (!port) return [id, port];
		const side = turnSide(port.side, turn);
		const onUWall = port.side === 'left' || port.side === 'right';
		const offset = turnPoint(onUWall ? { x: 0, y: port.offset } : { x: port.offset, y: 0 }, turn);
		return [id, { side, offset: side === 'left' || side === 'right' ? offset.y : offset.x }];
	}));
}

export function turnLink(link: Connection, turn: Direction): Connection {
	if (!link[4] || !turn) return link;
	return [link[0], link[1], link[2], link[3], turnRims(link[4], turn)];
}

export function turnBoard(board: Board, turn: Direction): Board {
	if (!turn) return board;
	return {
		...board,
		platforms: board.platforms?.map(p => turnBounds(p, turn)),
		bays: board.bays?.map(p => turnBounds(p, turn)),
		nodes: board.nodes.map(node => ({
			...node,
			...turnPoint(node, turn),
			span: node.span && turn % 2 ? { width: node.span.height, height: node.span.width } : node.span,
			program: node.program && turnProgram(node.program, turn),
		})),
		links: board.links.map(link => turnLink(link, turn)),
	};
}

export function turnPaths(paths: ReadonlyMap<string, Point[]>, turn: Direction): Map<string, Point[]> {
	return new Map([...paths].map(([id, points]) => [id, points.map(p => turnProjection(p, turn))]));
}

export function turnFabric(fabric: ReturnType<typeof fabricFloor>, turn: Direction): ReturnType<typeof fabricFloor> {
	if (!turn) return fabric;
	const paths = turnPaths(fabric.paths, turn);
	const point = <T extends Point>(p: T): T => ({ ...p, ...turnProjection(p, turn) });
	const flight = (f: FabricFlight, pts = f.pts.map(point)): FabricFlight =>
		({ pts, length: polylineLength(pts), panelPasses: f.panelPasses.map(point) });
	return {
		paths,
		panels: fabric.panels.map(point),
		physical: fabric.physical.map(run => ({
			...run, pts: run.pts.map(point),
			walls: run.walls && [turnSide(run.walls[0], turn), turnSide(run.walls[1], turn)],
		})),
		flights: new Map([...fabric.flights].map(([id, f]) => [id, flight(f, paths.get(id))])),
		tails: new Map([...fabric.tails].map(([id, f]) => [id, { outbound: flight(f.outbound), returning: flight(f.returning) }])),
	};
}

type MountedProgram = NonNullable<Machine['program']>;
interface OrientedGrid {
	grid: Grid;
	width: number;
	index: number[];
	cell: number[];
	traces: (source: readonly Trace[]) => readonly Trace[];
}
const grids = new WeakMap<Grid, Map<number, OrientedGrid>>();

function gridAt(grid: Grid, width: number, turn: Direction): OrientedGrid {
	let views = grids.get(grid);
	if (!views) grids.set(grid, views = new Map());
	const key = width * 4 + turn;
	const existing = views.get(key);
	if (existing) return existing;
	const height = grid.length / width;
	const bounds = turnBounds({ x: 0, y: 0, width: width - 1, height: height - 1 }, turn);
	const columns = bounds.width + 1;
	const result = new Array<Grid[number]>(grid.length);
	const index = new Array<number>(grid.length), cell = new Array<number>(grid.length);
	const direction = (value: Direction | undefined) => value === undefined ? undefined : turnDirection(value, turn);
	for (let i = 0; i < grid.length; i++) {
		const p = turnPoint({ x: i % width, y: Math.floor(i / width) }, turn);
		const j = p.x - bounds.x + columns * (p.y - bounds.y);
		index[i] = j;
		cell[j] = i;
		const block = grid[i];
		result[j] = block && { ...block, direction: turnDirection(block.direction, turn), found: direction(block.found), miss: direction(block.miss) };
	}
	const batches = new WeakMap<readonly Trace[], readonly Trace[]>();
	function trace(source: ProgramTrace): ProgramTrace {
		return { ...source, steps: source.steps.map(step => ({
			...step, index: index[step.index], port: step.port === undefined ? undefined : index[step.port], out: direction(step.out),
		})), packInputs: source.packInputs?.map(trace), mergeInputs: source.mergeInputs?.map(trace) };
	}
	const view = { grid: result, width: columns, index, cell, traces(source: readonly Trace[]) {
		let batch = batches.get(source);
		if (!batch) batches.set(source, batch = source.map(trace));
		return batch;
	} };
	views.set(key, view);
	return view;
}

function turnProgram(program: MountedProgram, turn: Direction): MountedProgram {
	const view = gridAt(program.grid, program.width, turn);
	return {
		grid: view.grid, width: view.width, storeys: program.storeys,
		get traces() { return view.traces(program.traces); },
		floorStates: program.floorStates?.map(floor => ({
			get ready() { return floor.ready; },
			get traces() { return view.traces(floor.traces); },
		})),
	};
}

export function turnOpenRoof(roof: OpenRoof | undefined, turn: Direction): (OpenRoof & { sourceIndex?: readonly number[] }) | undefined {
	if (!roof || !turn) return roof;
	const view = gridAt(roof.grid, roof.width, turn);
	return { ...roof, grid: view.grid, width: view.width, sourceIndex: view.cell,
		get traces() { return view.traces(roof.traces); },
		selected: roof.selected === undefined ? undefined : view.index[roof.selected],
		choose: index => roof.choose(view.cell[index]),
	};
}
