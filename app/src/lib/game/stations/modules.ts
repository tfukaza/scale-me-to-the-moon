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
	/**
	 * Set while the stretch starts out of a Call: the exit the answer takes and when it came back. An answer of several
	 * `rows` leaves on as many trays, and each crosses the first `shared` cells of the stretch, through the Pack that
	 * makes them one page.
	 */
	resumed?: { readonly side: Direction; readonly returned: number; readonly found: boolean; readonly rows?: number; readonly shared?: number };
	/** The tray in the module grid's trace shape, the same record the deck painter animates. After a Pack it is the page's tray. */
	view: GridTrace;
}

/** A row tray's id is its request's with the row's place after the point, so the trays of one answer stay apart. */
const rowIds = 1024;
/** A standard serving layout (In, three belts, Call, Reply) costs one request's work on the machine. */
const standardMs = moduleDuration('in') + 3 * moduleDuration('turn') + moduleDuration('read') + moduleDuration('reply');
const programOf = (node: Machine) => node.program as { readonly grid: Grid; readonly width: number };

/** Why a walk stopped, for the request's failure. */
export function walkFailure(end: WalkEnd) {
	if (!('stop' in end)) return;
	return end.stop === 'unsupported' ? 'A module on the platform is not wired for this service yet.' : stopText[end.stop];
}

/** The work, in requests' worth on the machine, of the stretch the walk is on. Each row of an answer costs its own crossing. */
export function walkWork(node: Machine, walk: ModuleWalk) {
	const { grid } = programOf(node);
	const rows = walk.resumed?.rows ?? 1, shared = walk.resumed?.shared ?? 0;
	let ms = 0;
	walk.cells.forEach((cell, i) => { ms += moduleDuration(grid[cell]!.kind) * (i < shared ? rows : 1); });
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
 * the receipt of its write) out of the found lift; missed, it leaves empty by the miss lift. An answer of several
 * `rows` leaves one row to a tray, and they stay loose until a Pack: a Reply or another Call takes one tray.
 */
export function afterCall(walk: ModuleWalk, node: Machine, found: boolean, at: number, rows = 1) {
	if (!('call' in walk.end)) return;
	const { grid, width } = programOf(node);
	const { cells, outs, side, pack, end } = walkModules(grid, width, walk.visited, found ? 'row' : undefined, { call: walk.end.call, found });
	const several = found && rows > 1;
	walk.visited.push(...cells);
	walk.cells = cells;
	walk.outs = outs;
	walk.loaded = found;
	walk.answered ||= found;
	walk.end = several && pack === undefined && !('stop' in end) ? { stop: 'loose-rows' } : sendable(end, walk.loaded, walk.answered);
	walk.resumed = { side: side!, returned: at, found, ...(several ? { rows, shared: pack ?? cells.length } : {}) };
}

/**
 * Lays the stretch's steps over the time the processor worked on it, each module's share in proportion to its work,
 * as the module grid records a walk: one step per module, ending where the next begins, with the way the tray
 * leaves. A stretch out of a Call first finishes that Call's step: the answer rises on its return lift and leaves.
 * The rows of one answer rise one after another, each on a tray of its own, and are filed in the Pack; the last
 * closes the page and carries it on. A stopped tray leaves its last module toward whatever is missing or refuses
 * it, and the trace keeps why. Returns the trays added for rows, for the floor's record.
 */
export function paceWalk(walk: ModuleWalk, node: Machine, arrive: number, start: number, end: number) {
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
				view = { id: walk.view.id + row / rowIds, key: walk.view.key, at: resumed.returned, steps: [step], end: Infinity };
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
	if ('stop' in walk.end) {
		view.stop = walk.end.stop === 'unsupported' ? 'schema' : walk.end.stop;
		// A tray that left its last module rides on and spills; one that never left stops where it is.
		view.end = view.steps.at(-1)?.out !== undefined ? end + spillMs : end;
	}
	return trays;
}
