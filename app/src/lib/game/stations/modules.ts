import { moduleDuration, opposite, returnDuration, returnTile, spillMs, stopText, walkModules, type Direction, type Grid,
	type Step, type Trace as GridTrace, type WalkEnd } from '../resources/module-grid';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';

/**
 * A request crossing a server platform's modules. The platform's processor does the modules' work; a Call hands the
 * request to storage and the walk goes on from the Call's exit when the answer comes back. Everything here is plain
 * data on the request, so a saved run resumes a tray where it stood.
 */
export interface ModuleWalk {
	readonly node: string;
	/** Every cell the tray has crossed, in order. */
	readonly visited: number[];
	/** The cells of the stretch the platform is working on now, and the way the tray leaves each one. */
	cells: number[];
	outs: (Direction | undefined)[];
	/** Where that stretch ends: a Call waiting on storage, the Reply, or a stop. */
	end: WalkEnd;
	/** Whether the tray carries a record: an edit brings one in, and a Call that found its row sends one back. */
	loaded: boolean;
	/** Whether some store has answered this request. A Reply sends nothing before one has. */
	answered: boolean;
	/** Set while the stretch starts out of a Call: the step of that Call, the exit the answer takes and when it came back. */
	resumed?: { readonly side: Direction; readonly returned: number; readonly found: boolean };
	/** The walk in the module grid's trace shape, the same record the deck painter animates. */
	readonly view: GridTrace;
}

/** A standard serving layout (In, three belts, Call, Reply) costs one request's work on the machine. */
const standardMs = moduleDuration('in') + 3 * moduleDuration('turn') + moduleDuration('read') + moduleDuration('reply');
const programOf = (node: Machine) => node.program as { readonly grid: Grid; readonly width: number };

/** Why a walk stopped, for the request's failure. */
export function walkFailure(end: WalkEnd) {
	if (!('stop' in end)) return;
	return end.stop === 'unsupported' ? 'A module on the platform is not wired for this service yet.' : stopText[end.stop];
}

/** The work, in requests' worth on the machine, of crossing `cells`. */
export function walkWork(node: Machine, cells: readonly number[]) {
	const { grid } = programOf(node);
	let ms = 0;
	for (const i of cells) ms += moduleDuration(grid[i]!.kind);
	return Math.max(0.05, ms / standardMs);
}

/** Starts a request's walk at the platform's In, or returns the walk it is already on at this platform. */
export function walkAt(trace: Trace, node: Machine, at: number): ModuleWalk {
	if (trace.walk?.node === node.id) return trace.walk;
	const { grid, width } = programOf(node);
	const loaded = trace.kind === 'edit';
	const { cells, outs, end } = walkModules(grid, width, [], loaded ? 'loaded' : undefined);
	const walk: ModuleWalk = { node: node.id, visited: [...cells], cells, outs, end: sendable(end, loaded, false), loaded, answered: false,
		view: { id: trace.id, key: String(trace.key), at, steps: [], end: Infinity } };
	trace.walk = walk;
	return walk;
}

/** A Reply sends the record a store answered with. Without one the tray stops there; an Empty reply needs none. */
function sendable(end: WalkEnd, loaded: boolean, answered: boolean): WalkEnd {
	return 'reply' in end && !end.empty && !(loaded && answered) ? { stop: 'no-value' } : end;
}

/**
 * The machines the Call the tray stands at is cabled to. Undefined when the tray is not at a Call of this platform,
 * or when the platform's cables name no Call, and then the request may use every machine the platform reaches.
 */
export function callReach(walk: ModuleWalk | undefined, node: Machine): readonly string[] | undefined {
	if (!walk || walk.node !== node.id || !('call' in walk.end)) return;
	return programOf(node).grid[walk.end.call]?.to;
}

/**
 * The answer came back to the Call at `at`: the tray goes on from the Call's exit. Found, it carries the record (or
 * the receipt of its write) out of the found lift; missed, it leaves empty by the miss lift.
 */
export function afterCall(walk: ModuleWalk, node: Machine, found: boolean, at: number) {
	if (!('call' in walk.end)) return;
	const { grid, width } = programOf(node);
	const { cells, outs, side, end } = walkModules(grid, width, walk.visited, found ? 'row' : undefined, { call: walk.end.call, found });
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.loaded = found;
	walk.answered ||= found;
	walk.end = sendable(end, walk.loaded, walk.answered);
	walk.resumed = { side: side!, returned: at, found };
}

/**
 * Lays the stretch's steps over the time the processor worked on it, each module's share in proportion to its work,
 * as the module grid records a walk: one step per module, ending where the next begins, with the way the tray
 * leaves. A stretch out of a Call first finishes that Call's step: the answer rises on its return lift and leaves.
 * A stopped tray leaves its last module toward whatever is missing or refuses it, and the trace keeps why.
 */
export function paceWalk(walk: ModuleWalk, node: Machine, arrive: number, start: number, end: number) {
	const { grid, width } = programOf(node);
	const { view, resumed } = walk;
	const weights = walk.cells.map(i => moduleDuration(grid[i]!.kind));
	const lift = resumed ? returnDuration() : 0;
	const total = weights.reduce((a, b) => a + b, lift) || 1;
	const share = (ms: number) => (end - start) * ms / total;
	let t = start;
	const call = resumed && view.steps.at(-1);
	if (call && resumed) {
		const block = grid[call.index]!;
		const depart = call.end;
		call.port = returnTile(call.index, block.direction, resumed.side, width);
		call.out = opposite[block.direction];
		call.call = { id: view.id, source: 'storage', depart, arrive: depart, start: depart, end: resumed.returned,
			returned: resumed.returned, liftAt: start, resume: start, found: resumed.found, ...(resumed.found ? { value: 'row' } : {}) };
		t = start + share(lift);
		call.end = t;
		walk.resumed = undefined;
	}
	walk.cells.forEach((index, i) => {
		const next = t + share(weights[i]);
		const step: Step = { index, arrive: i || call ? t : arrive, start: t, end: next };
		if (walk.outs[i] !== undefined) step.out = walk.outs[i];
		view.steps.push(step);
		t = next;
	});
	if ('stop' in walk.end) {
		view.stop = walk.end.stop === 'unsupported' ? 'schema' : walk.end.stop;
		// A tray that left its last module rides on and spills; one that never left stops where it is.
		view.end = view.steps.at(-1)?.out !== undefined ? end + spillMs : end;
	}
}
