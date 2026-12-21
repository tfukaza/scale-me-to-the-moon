import { mergeLane, moduleDuration, opposite, returnDuration, returnTile, spillMs, stopText, walkModules, type Direction, type Grid, type OutletPick,
	type Step, type Trace as GridTrace, type WalkEnd } from '../resources/module-grid';
import type { Machine } from '../service/topology';
import { requestField, type Trace } from '../service/workload';
import type { Kernel } from '../engine/kernel';
import { outletsFor } from '../resources/route-rules';

/**
 * A request crossing a server platform's modules. The platform's processor does the modules' work; a Query hands the
 * request to storage and the walk goes on from the Query's exit when the answer comes back. Everything here is plain
 * data on the request, so a saved run resumes a tray where it stood.
 */
export interface ModuleWalk {
	readonly node: string;
	/** Every cell the tray has crossed, in order. */
	readonly visited: number[];
	/** The cells of the stretch the platform is working on now, and the way the tray leaves each one. */
	cells: number[];
	outs: (Direction | undefined)[];
	/** Where that stretch ends: a Query waiting on storage, the Reply, or a stop. */
	end: WalkEnd;
	/** Whether the tray carries a record: an edit brings one in, and a Query that found its row sends one back. */
	loaded: boolean;
	/** Whether some store has answered this request. A Reply sends nothing before one has. */
	answered: boolean;
	/**
	 * Set while the stretch starts out of a Query: the exit the answer takes and when it came back. An answer of several
	 * `rows` leaves on as many trays, and each crosses the first `shared` cells of the stretch, through the Pack that
	 * makes them one page.
	 */
	resumed?: { readonly side: Direction; readonly returned: number; readonly found: boolean; readonly rows?: number; readonly shared?: number };
	/** Set on both trays once a Splitter has made two of the request: a Merge seats them side by side. */
	forked?: true;
	/** The revision of the platform's layout the walk started on (`Machine.program.revision`). */
	revision?: number;
	/** The tray in the module grid's trace shape, the same record the deck painter animates. After a Pack it is the page's tray. */
	view: GridTrace;
}

/** A standard serving layout (Ethernet, three belts, Query, Reply) costs one request's work on the machine. */
const standardMs = moduleDuration('ethernet') + 3 * moduleDuration('turn') + moduleDuration('query') + moduleDuration('reply');
const programOf = (node: Machine) => node.program as NonNullable<Machine['program']>;

/** True when the walk is on this platform but its modules have been fitted, lifted, moved or turned since it started:
 * its cell numbers no longer name the modules it was crossing. */
export function staleWalk(walk: ModuleWalk, node: Machine) {
	return walk.node === node.id && (walk.revision ?? 0) !== (programOf(node).revision ?? 0);
}
/** Why a tray stopped on a platform whose layout changed under it. */
export const movedUnderTray = 'The modules under this tray were changed while it crossed the platform.';

/** Why a walk stopped, for the request's failure. An empty tray at the Reply names what went wrong first. */
export function walkFailure(end: WalkEnd, t: Trace) {
	if (!('stop' in end)) return;
	if (end.stop === 'unsupported') return 'A module on the platform is not wired for this service yet.';
	if (end.stop === 'no-value' && t.setback) return stopText[end.stop] + ' ' + t.setback;
	if (end.stop === 'no-value' && t.outcome && t.outcome !== 'ok') return stopText[end.stop] + ' Its last Query ended ' + t.outcome + '.';
	return stopText[end.stop];
}

/** The work, in requests' worth on the machine, of the stretch the walk is on. Each row of an answer costs its own crossing. */
export function walkWork(node: Machine, walk: ModuleWalk) {
	const { grid } = programOf(node);
	const rows = walk.resumed?.rows ?? 1, shared = walk.resumed?.shared ?? 0;
	let ms = 0;
	walk.cells.forEach((cell, i) => { ms += moduleDuration(grid[cell]!.kind) * (i < shared ? rows : 1); });
	return Math.max(0.05, ms / standardMs);
}

/**
 * How each Router on platform `node` chooses an outlet for request `t`: the outlets its rules allow (numbered from 1
 * as the player reads them) that have a belt on them, in turn. The turn is kept per Router, in the saved state.
 */
export function outletPick(k: Kernel, node: Machine, t: Trace): OutletPick {
	return (index, block, attached, loaded) => {
		const allowed = outletsFor(block.routes, field => field === 'loaded' ? loaded : requestField(t, field));
		let count = 0;
		for (const outlet of attached) if (!allowed || allowed.includes(String(outlet + 1))) count++;
		if (!count) return;
		let turn = k.cursor(node.id + '#' + index) % count;
		for (const outlet of attached) if ((!allowed || allowed.includes(String(outlet + 1))) && turn-- === 0) return outlet;
	};
}

/**
 * Starts a request's walk at the Ethernet module the cable it came in on plugs into, or returns the walk it is already
 * on at this platform.
 */
export function walkAt(trace: Trace, node: Machine, at: number, pick: OutletPick): ModuleWalk {
	if (trace.walk?.node === node.id) return trace.walk;
	const { grid, width, revision, intakes } = programOf(node);
	const loaded = trace.kind === 'edit';
	const came = trace.path?.findLast(hop => hop.to === node.id)?.from;
	const ethernet = came === undefined ? undefined : intakes?.[came];
	const { cells, outs, end } = walkModules(grid, width, [], loaded ? 'loaded' : undefined, { ethernet }, pick);
	const walk: ModuleWalk = { node: node.id, visited: [...cells], cells, outs, end: sendable(end, loaded, false, grid), loaded, answered: false,
		...(revision ? { revision } : {}),
		view: { id: trace.id, key: String(trace.key), at, steps: [], end: Infinity } };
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

/**
 * The answer came back to the Query at `at`: the tray goes on from the Query's exit. Found, it carries the record (or
 * the receipt of its write) out of the found lift; missed, it leaves empty by the miss lift. An answer of several
 * `rows` leaves one row to a tray, and they stay loose until a Pack: a Reply or another Query takes one tray.
 */
export function afterCall(walk: ModuleWalk, node: Machine, found: boolean, at: number, pick: OutletPick, rows = 1) {
	if (!('call' in walk.end)) return;
	const { grid, width } = programOf(node);
	const { cells, outs, side, pack, end } = walkModules(grid, width, walk.visited, found ? 'row' : undefined, { call: walk.end.call, found }, pick);
	const several = found && rows > 1;
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.loaded = found;
	walk.answered ||= found;
	walk.end = several && pack === undefined && !('stop' in end) ? { stop: 'loose-rows' } : sendable(end, walk.loaded, walk.answered, grid);
	walk.resumed = { side: side!, returned: at, found, ...(several ? { rows, shared: pack ?? cells.length } : {}) };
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
	const leaving = (): GridTrace => ({ id: id(), key: came.key, at: here.start, steps: [{ ...here }], end: Infinity });
	came.end = at;
	walk.view = leaving();
	walk.forked = true;
	const other: ModuleWalk = { node: walk.node, visited: [...walk.visited], cells: [], outs: [], end: walk.end,
		loaded: walk.loaded, answered: walk.answered, forked: true, view: leaving() };
	([walk, other] as const).forEach((tray, way) =>
		leave(tray, walkModules(grid, width, tray.visited, tray.loaded ? 'row' : undefined, { split: index, way: way ? 1 : 0 }, pick), grid));
	return other;
}

/** The first of a request's two trays to reach a Merge waits in its lane for the other. */
export function parkAtMerge(walk: ModuleWalk) {
	walk.view.parkedAtMerge = true;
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
		const lead = walk.view, rear = waiting.view;
		const arrived = lead.steps.pop()!, lane = arrived.merge?.lane ?? 1;
		lead.mergeLane = lane;
		lead.end = at;
		joined = { id, key: lead.key, at, end: Infinity, steps: [{ ...arrived, merge: { received: 2, total: 2 } }],
			mergeInputs: [{ ...rear }, { ...lead, steps: [...lead.steps, { ...arrived, merge: { lane, received: 2, total: 2 } }] }] };
		rear.parkedAtMerge = false;
		rear.end = at;
		walk.view = joined;
		walk.loaded ||= waiting.loaded;
		walk.answered ||= waiting.answered;
		for (const cell of waiting.visited) if (!walk.visited.includes(cell)) walk.visited.push(cell);
	}
	leave(walk, walkModules(grid, width, walk.visited, walk.loaded ? 'row' : undefined, { merge: walk.end.merge }, pick), grid);
	return joined;
}

/** The request ended somewhere else: a tray waiting on the platform for it stops where it stands. */
export function abandonWalk(walk: ModuleWalk, at: number) {
	walk.view.parkedAtMerge = false;
	walk.view.stop = 'no-value';
	walk.view.end = at;
}

/** Sets the walk on the stretch out of the module its last step stands on, which the tray leaves by `side`. */
function leave(walk: ModuleWalk, { cells, outs, side, end }: ReturnType<typeof walkModules>, grid: Grid) {
	walk.view.steps.at(-1)!.out = side;
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.end = sendable(end, walk.loaded, walk.answered, grid);
}

/**
 * Lays the stretch's steps over the time the processor worked on it, each module's share in proportion to its work,
 * as the module grid records a walk: one step per module, ending where the next begins, with the way the tray
 * leaves. A stretch out of a Query first finishes that Query's step: the answer rises on its return lift and leaves.
 * The rows of one answer rise one after another, each on a tray of its own, and are filed in the Pack; the last
 * closes the page and carries it on. A stopped tray leaves its last module toward whatever is missing or refuses
 * it, and the trace keeps why. Returns the trays the stretch adds for further rows, each with an id from `id`, for
 * the floor's record.
 */
export function paceWalk(walk: ModuleWalk, node: Machine, arrive: number, start: number, end: number, id: () => number) {
	const { grid, width } = programOf(node);
	const { resumed, cells, outs } = walk;
	const rows = resumed?.rows ?? 1, shared = rows > 1 ? resumed!.shared! : 0;
	const weights = cells.map(i => moduleDuration(grid[i]!.kind));
	const lift = resumed ? returnDuration() : 0;
	let each = lift;
	for (let i = 0; i < shared; i++) each += weights[i];
	const total = weights.reduce((a, b) => a + b, lift) + (rows - 1) * each || 1;
	const share = (ms: number) => (end - start) * ms / total;
	const trays: GridTrace[] = [];
	let view = walk.view, t = start;
	const call = resumed && view.steps.at(-1);
	const lay = (from: number, to: number) => {
		for (let i = from; i < to; i++) {
			const next = t + share(weights[i]);
			const step: Step = { index: cells[i], arrive: i || call ? t : arrive, start: t, end: next };
			if (outs[i] !== undefined) step.out = outs[i];
			view.steps.push(step);
			t = next;
		}
	};
	if (call && resumed) {
		const block = grid[call.index]!;
		const depart = call.end;
		for (let row = 0; row < rows; row++) {
			let step = call;
			if (row) {
				// A later row has no outbound trip of its own: its tray starts on the return lift.
				step = { index: call.index, returnOnly: true, arrive: resumed.returned, start: t, end: t };
				view = { id: id(), key: walk.view.key, at: resumed.returned, steps: [step], end: Infinity };
				trays.push(view);
			}
			step.port = returnTile(call.index, block.direction, resumed.side, width);
			step.out = opposite[block.direction];
			step.call = { id: walk.view.id, source: 'storage', depart, arrive: depart, start: depart, end: resumed.returned,
				returned: resumed.returned, liftAt: t, resume: t, found: resumed.found, ...(resumed.found ? { value: 'row' } : {}),
				...(rows > 1 ? { row } : {}) };
			t += share(lift);
			step.end = t;
			lay(0, shared);
			if (rows === 1) continue;
			const last = view.steps.at(-1)!, closes = row + 1 === rows;
			if (grid[last.index]?.kind === 'pack') {
				last.pack = { received: row + 1, total: rows, strokes: closes ? 1 : 0, products: closes ? ['page'] : [] };
				if (closes) last.packed = 'page';
				else delete last.out;
			}
			if (!closes) view.end = t;
		}
		walk.view = view;
		walk.resumed = undefined;
	}
	lay(shared, cells.length);
	const last = view.steps.at(-1), before = view.steps.at(-2);
	if (last && before?.out !== undefined && 'merge' in walk.end && walk.forked)
		last.merge = { lane: mergeLane(grid, width, last.index, before.out), received: 1, total: 2 };
	if ('stop' in walk.end) {
		view.stop = walk.end.stop === 'unsupported' ? 'schema' : walk.end.stop;
		// A tray that left its last module rides on and spills; one that never left stops where it is.
		view.end = view.steps.at(-1)?.out !== undefined ? end + spillMs : end;
	}
	return trays;
}
