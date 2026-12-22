import { mergeLane, moduleMove, moduleWork, opposite, returnDuration, returnTile, spillMs, stopText, walkModules, type Block, type Direction, type Grid, type OutletPick,
	type Step, type Trace as GridTrace, type WalkEnd } from '../resources/module-grid';
import { machines, serviceCapacity, type Machine } from '../service/topology';
import { requestField, type Trace } from '../service/workload';
import type { Kernel } from '../engine/kernel';
import { claimed, takes } from '../resources/route-rules';

/**
 * A tray crossing a server platform's modules, one module at a time (`trays.ts`). The walk is the path: the stretch of
 * modules the tray is on, up to the next Query, Splitter, Merge, Reply or stop, and where it stands on it. A Query
 * hands the request to storage and the walk goes on from the Query's return lift when the answer comes back.
 * Everything here is plain data on the request, so a saved run resumes a tray where it stood.
 */
export interface ModuleWalk {
	readonly node: string;
	/** Every cell the tray has crossed or is about to, in order. */
	readonly visited: number[];
	/** The cells of the stretch the tray is on, and the way it leaves each one. */
	cells: number[];
	outs: (Direction | undefined)[];
	/** Which of `cells` the tray is on or travelling onto. -1 before the first. */
	pos: number;
	/** Where that stretch ends: a Query waiting on storage, the Reply, or a stop. A row of an answer that is not its last is filed in the Pack. */
	end: WalkEnd | { readonly filed: true };
	/** Whether the tray carries a record: an edit brings one in, and a Query that found its row sends one back. */
	loaded: boolean;
	/** Whether some store has answered this request. A Reply sends nothing before one has. */
	answered: boolean;
	/** Set on each tray of an answer of several rows until the Pack has it: which row it carries, of how many. */
	rows?: { readonly row: number; readonly total: number };
	/** How many ordinary requests' worth of work its Queries do on this request, when not one. */
	work?: number;
	/** Set on both trays once a Splitter has made two of the request: a Merge seats them side by side. */
	forked?: true;
	/** The revision of the platform's layout the walk started on (`Machine.program.revision`). */
	revision?: number;
	/** The tray in the module grid's trace shape, the same record the deck painter animates. After a Pack it is the page's tray. */
	view: GridTrace;
}

export const programOf = (node: Machine) => node.program as NonNullable<Machine['program']>;

/**
 * A platform's CPU speed: its tier, as a multiple of the base tier. It divides every travel and work time on the
 * platform's modules, and leaves the cables alone.
 */
export function cpuSpeed(node: Machine) {
	return serviceCapacity(node) / machines[node.kind].capacity;
}

/** True when the walk is on this platform but its modules have been fitted, lifted, moved or turned since it started:
 * its cell numbers no longer name the modules it was crossing. */
export function staleWalk(walk: ModuleWalk, node: Machine) {
	return walk.node === node.id && (walk.revision ?? 0) !== (programOf(node).revision ?? 0);
}
/** Why a tray stopped on a platform whose layout changed under it. */
export const movedUnderTray = 'The modules under this tray were changed while it crossed the platform.';
/** True when the walk is on a deck of this platform's stack that has been taken away since it started. */
export function strandedWalk(walk: ModuleWalk, node: Machine) {
	return walk.node === node.id && (walk.view.storey ?? 0) >= (programOf(node).storeys ?? 1);
}
/** Why a tray stopped on a platform that lost the deck it was crossing. */
export const deckRemoved = 'The deck this tray was crossing was taken off the platform.';
/** The deck a tray made from the tray of `view` stays on: the same one. */
const onStorey = (view: GridTrace): Pick<GridTrace, 'storey'> => view.storey ? { storey: view.storey } : {};

/** Why a walk stopped, for the request's failure. An empty tray at the Reply names what went wrong first. */
export function walkFailure(end: ModuleWalk['end'], t: Trace) {
	if (!('stop' in end)) return;
	if (end.stop === 'unsupported') return 'A module on the platform is not wired for this service yet.';
	if (end.stop === 'no-value' && t.setback) return stopText[end.stop] + ' ' + t.setback;
	if (end.stop === 'no-value' && t.outcome && t.outcome !== 'ok') return stopText[end.stop] + ' Its last Query ended ' + t.outcome + '.';
	return stopText[end.stop];
}

/**
 * How each Router on platform `node` chooses an outlet for request `t`: the outlets that may take it by the Router's
 * rules (numbered from 1 as the player reads them) and have a belt on them, in turn. A request that passes the
 * conditions of an outlet with no belt stops at the Router. The turn is kept per Router, in the saved state.
 */
export function outletPick(k: Kernel, node: Machine, t: Trace): OutletPick {
	return (index, block, attached, loaded) => {
		const fields = (field: string) => field === 'loaded' ? loaded : requestField(t, field);
		const outlets = 2 * Math.max(1, block.length ?? 1) + 1;
		const isClaimed = claimed(block.routes, fields, name => Number(name) >= 1 && Number(name) <= outlets);
		let count = 0;
		for (const outlet of attached) if (takes(block.routes, String(outlet + 1), fields, isClaimed)) count++;
		if (!count) return;
		let turn = k.cursor(node.id + '#' + index) % count;
		for (const outlet of attached) if (takes(block.routes, String(outlet + 1), fields, isClaimed) && turn-- === 0) return outlet;
	};
}

/** Starts a request's walk at the Ethernet module the cable it came in on plugs into. */
export function walkAt(trace: Trace, node: Machine, at: number, pick: OutletPick): ModuleWalk {
	const { grid, width, revision, intakes } = programOf(node);
	const loaded = trace.kind === 'edit';
	const came = trace.path?.findLast(hop => hop.to === node.id)?.from;
	const ethernet = came === undefined ? undefined : intakes?.[came];
	const { cells, outs, end } = walkModules(grid, width, [], loaded ? 'loaded' : undefined, { ethernet }, pick);
	const walk: ModuleWalk = { node: node.id, visited: [...cells], cells, outs, pos: -1, end: sendable(end, loaded, false, grid), loaded, answered: false,
		...(revision ? { revision } : {}),
		view: { id: trace.id, key: String(trace.key), at, steps: [], end: Infinity, ...(loaded ? { initial: 'row', ...(typeof trace.body?.part === 'string' ? { initialCargo: trace.body.part } : {}) } : {}) } };
	trace.walk = walk;
	trace.setback = undefined;
	return walk;
}

/** A Reply sends the record a store answered with. Without one the tray stops there; an Empty reply needs none. */
/** Where the walk really ends: a Reply with nothing to return, or a Query with no cable to ask over, stops the tray. */
function sendable(end: WalkEnd, loaded: boolean, answered: boolean, grid: Grid): WalkEnd {
	if ('call' in end && !grid[end.call]?.to?.length) return { stop: 'no-source' };
	return 'reply' in end && !end.empty && !(loaded && answered) ? { stop: 'no-value' } : end;
}

/** The machines the Query the tray stands at is cabled to. Undefined when the tray is not at a Query of this platform. */
export function callReach(walk: ModuleWalk | undefined, node: Machine): readonly string[] | undefined {
	if (!walk || walk.node !== node.id || !('call' in walk.end)) return;
	return programOf(node).grid[walk.end.call]?.to;
}

/** The statement of the Query the tray stands at, when that Query has one. */
export function callStatement(walk: ModuleWalk | undefined, node: Machine) {
	if (!walk || walk.node !== node.id || !('call' in walk.end)) return;
	return programOf(node).grid[walk.end.call]?.statement;
}

/** An answer on its way up a Query's return lift: the exit it takes, and how many trays it comes on. */
export interface Answer {
	readonly side: Direction;
	readonly found: boolean;
	readonly rows: number;
	/** How many cells of the stretch each row's tray crosses: up to and through the Pack, or all of them without one. */
	readonly shared: number;
	readonly packed: boolean;
}

/**
 * The answer came back to the Query: the walk is set on the stretch out of the Query's exit. Found, the tray carries the
 * record (or the receipt of its write) out of the found lift; missed, it leaves empty by the miss lift. An answer of
 * several `rows` leaves one row to a tray, and they stay loose until a Pack: a Reply or another Query takes one tray.
 */
export function afterCall(walk: ModuleWalk, node: Machine, found: boolean, pick: OutletPick, rows = 1): Answer | undefined {
	if (!('call' in walk.end)) return;
	const { grid, width } = programOf(node);
	const { cells, outs, side, pack, end } = walkModules(grid, width, walk.visited, found ? 'row' : undefined, { call: walk.end.call, found }, pick);
	const several = found && rows > 1;
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.pos = -1;
	walk.loaded = found;
	walk.answered ||= found;
	walk.end = several && pack === undefined && !('stop' in end) ? { stop: 'loose-rows' } : sendable(end, walk.loaded, walk.answered, grid);
	return { side: side!, found, rows: several ? rows : 1, shared: several ? pack ?? cells.length : 0, packed: several && pack !== undefined };
}

/**
 * The trays `answer` rises on, in the order they take the Query's return lift, and the tile of that lift. The tray
 * that went down comes back up with the first row. Each further row has a tray of its own, with an id from `id`, that
 * starts on the lift; the last carries the request on, and the others cross only the cells up to the Pack that files them.
 */
export function answerTrays(walk: ModuleWalk, node: Machine, answer: Answer, at: number, id: () => number,
	values?: readonly import('../resources/rows').Row[]) {
	const { grid, width } = programOf(node);
	const sent = walk.view.steps.at(-1)!, block = grid[sent.index]!;
	const port = returnTile(sent.index, block.direction, answer.side, width);
	const { rows, shared } = answer, asked = walk.view.id, key = walk.view.key, depart = sent.depart ?? sent.worked;
	const walks: ModuleWalk[] = [];
	let view = walk.view;
	for (let row = 0; row < rows; row++) {
		let step = sent;
		if (row) {
			// A later row has no outbound trip of its own: its tray starts on the return lift.
			step = { index: sent.index, returnOnly: true, arrive: at, start: at, moved: at, worked: at, end: Infinity };
			view = { id: id(), key, at, steps: [step], end: Infinity, ...onStorey(walk.view) };
		}
		const part = values?.[row]?.part;
		step.port = port;
		step.out = opposite[block.direction];
		step.call = { id: asked, source: 'storage', depart, arrive: depart, start: depart, end: at, returned: at, liftAt: Infinity, resume: Infinity,
			found: answer.found, ...(answer.found ? { value: 'row', ...(typeof part === 'string' ? { cargo: part } : {}) } : {}), ...(rows > 1 ? { row } : {}) };
		if (row + 1 === rows) {
			walk.view = view;
			if (rows > 1) walk.rows = { row, total: rows };
			walks.push(walk);
		} else walks.push({ node: walk.node, visited: [], cells: walk.cells.slice(0, shared), outs: walk.outs.slice(0, shared), pos: -1,
			end: answer.packed ? { filed: true } : walk.end, loaded: true, answered: true, rows: { row, total: rows }, view });
	}
	return { port, walks };
}

/** The return lift has taken the tray at `at`: it rises onto the deck. Returns when it is up. */
export function riseOnLift(walk: ModuleWalk, node: Machine, at: number) {
	const call = walk.view.steps.at(-1)?.call;
	const up = at + returnDuration(cpuSpeed(node));
	if (call) {
		call.liftAt = at;
		call.resume = up;
	}
	return up;
}

/** How long module `block` works on the walk's tray, at CPU speed 1. */
function workOn(walk: ModuleWalk, block: Block) {
	// A Query does the request's own work. A Router reads the request at its first segment, and the others pass it on.
	if (block.kind === 'query') return moduleWork('query') * (walk.work ?? 1);
	if (block.kind === 'router' && block.segment) return 0;
	return moduleWork(block.kind);
}

/**
 * The tray has reached the platform at `at` and its Ethernet is taken: it waits in the Ethernet's buffer, and its
 * record says so until `enterModule` fills in when it started.
 */
export function awaitEthernet(walk: ModuleWalk, at: number) {
	if (walk.pos >= 0 || walk.view.steps.length || !walk.cells.length) return;
	walk.view.steps.push({ index: walk.cells[0], arrive: at, start: Infinity, moved: Infinity, worked: Infinity, end: Infinity });
}

/**
 * The next module of the stretch has taken the tray at `at`, which asked for it at `asked`: the tray leaves the module
 * it was on, travels in and is worked on. Writes the step as the module grid records a walk, with the way the tray
 * will leave. `met` says the other tray of its request is seated in this Merge already. Returns when the tray reaches
 * the module and when the module's work on it ends.
 */
export function enterModule(walk: ModuleWalk, node: Machine, asked: number, at: number, met = false) {
	const { grid, width } = programOf(node), speed = cpuSpeed(node);
	const view = walk.view, before = view.steps.at(-1);
	const cell = walk.cells[++walk.pos], block = grid[cell]!;
	const moved = at + moduleMove(block.kind, speed), worked = moved + workOn(walk, block) / speed;
	let step: Step;
	if (before && before.index === cell && !Number.isFinite(before.start)) {
		step = before;
		step.start = at;
		step.moved = moved;
		step.worked = worked;
	} else {
		if (before) before.end = at;
		step = { index: cell, arrive: asked, start: at, moved, worked, end: Infinity };
		view.steps.push(step);
	}
	const out = walk.outs[walk.pos];
	if (out !== undefined) step.out = out;
	if (block.kind === 'merge' && walk.forked && before?.out !== undefined)
		step.merge = { lane: mergeLane(grid, width, cell, before.out), received: met ? 2 : 1, total: 2 };
	if (block.kind === 'pack' && walk.rows) {
		const { row, total } = walk.rows, closes = row + 1 === total;
		step.pack = { received: row + 1, total, strokes: closes ? 1 : 0, products: closes ? ['page'] : [] };
		if (closes) {
			step.packed = 'page';
			walk.rows = undefined;
		} else delete step.out;
	}
	return { moved, worked };
}

/**
 * The tray stands at a Splitter: two trays leave it, one by each exit, both carrying what it carried. The record of
 * the tray that came in ends there and each tray that leaves starts a record of its own, with an id from `id`. The
 * walk goes on as the first; returns the second's.
 */
export function splitWalk(walk: ModuleWalk, node: Machine, at: number, id: () => number, pick: OutletPick) {
	if (!('split' in walk.end)) return;
	const { grid, width } = programOf(node);
	const index = walk.end.split, came = walk.view, here = came.steps.at(-1)!;
	const leaving = (): GridTrace => ({ id: id(), key: came.key, at: here.start, steps: [{ ...here, end: Infinity }], end: Infinity, ...onStorey(came) });
	here.end = at;
	came.end = at;
	walk.view = leaving();
	walk.forked = true;
	const other: ModuleWalk = { node: walk.node, visited: [...walk.visited], cells: [], outs: [], pos: -1, end: walk.end,
		loaded: walk.loaded, answered: walk.answered, forked: true, ...(walk.revision ? { revision: walk.revision } : {}), view: leaving() };
	([walk, other] as const).forEach((tray, way) =>
		leave(tray, walkModules(grid, width, tray.visited, tray.loaded ? 'row' : undefined, { split: index, way: way ? 1 : 0 }, pick), grid));
	return other;
}

/**
 * The tray goes on out of a Merge. When `waiting` is the other tray of its request, the two leave as one tray,
 * `id`, carrying what either found. Returns that tray's record, for the floor.
 */
export function mergeWalk(walk: ModuleWalk, node: Machine, at: number, pick: OutletPick, waiting?: ModuleWalk, id?: number) {
	if (!('merge' in walk.end)) return;
	const { grid, width } = programOf(node);
	let joined: GridTrace | undefined;
	if (waiting && id !== undefined) {
		const lead = walk.view, rear = waiting.view, cell = lead.steps[lead.steps.length - 1].index;
		const load = carried(walk.loaded || !waiting.loaded ? lead : rear);
		closeView(rear, at);
		closeView(lead, at);
		// The two records end here, in their seats, and the one tray's begins at the centre with what they carried.
		joined = { id, key: lead.key, at, end: Infinity, ...load, ...onStorey(lead),
			steps: [{ index: cell, arrive: at, start: at, moved: at, worked: at, end: Infinity, merge: { received: 2, total: 2 } }] };
		walk.view = joined;
		walk.loaded ||= waiting.loaded;
		walk.answered ||= waiting.answered;
		for (const cell of waiting.visited) if (!walk.visited.includes(cell)) walk.visited.push(cell);
	}
	leave(walk, walkModules(grid, width, walk.visited, walk.loaded ? 'row' : undefined, { merge: walk.end.merge }, pick), grid);
	return joined;
}

/** What the tray of `view` carries now, as the load a tray made from it starts with. */
function carried(view: GridTrace): Pick<GridTrace, 'initial' | 'initialCargo'> {
	for (let i = view.steps.length - 1; i >= 0; i--) {
		const { call, packed } = view.steps[i];
		if (packed !== undefined) return { initial: packed };
		if (call && Number.isFinite(call.liftAt)) return { initial: call.value, ...(call.cargo !== undefined ? { initialCargo: call.cargo } : {}) };
	}
	return { initial: view.initial, ...(view.initialCargo !== undefined ? { initialCargo: view.initialCargo } : {}) };
}

/** The tray's record ends at `at` where it stands: a step it was waiting for or resting on is closed there. */
export function closeView(view: GridTrace, at: number) {
	const step = view.steps.at(-1);
	if (step) {
		// A saved run keeps an unknown time as no number at all.
		if (!Number.isFinite(step.start)) step.start = step.moved = step.worked = at;
		if (!Number.isFinite(step.end)) step.end = at;
	}
	view.end = at;
}

/** The request ended somewhere else, or the platform dropped its trays: a tray on the platform stops where it stands. */
export function abandonWalk(walk: ModuleWalk, at: number) {
	closeView(walk.view, at);
	walk.view.stop = 'no-value';
}

/**
 * The tray came to the end of what it can cross and stops, and its record keeps why. One that left its last module
 * rides on a short way and spills; one that never left stops where it is.
 */
export function stopWalk(walk: ModuleWalk, at: number) {
	if (!('stop' in walk.end)) return;
	const rode = walk.view.steps.at(-1)?.out !== undefined;
	closeView(walk.view, at);
	walk.view.stop = walk.end.stop === 'unsupported' ? 'schema' : walk.end.stop;
	if (rode) walk.view.end = at + spillMs;
}

/** Sets the walk on the stretch out of the module its last step stands on, which the tray leaves by `side`. */
function leave(walk: ModuleWalk, { cells, outs, side, end }: ReturnType<typeof walkModules>, grid: Grid) {
	walk.view.steps.at(-1)!.out = side;
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.pos = -1;
	walk.end = sendable(end, walk.loaded, walk.answered, grid);
}
