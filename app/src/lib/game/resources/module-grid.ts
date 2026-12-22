
import { modules, returnLiftMs, type ModuleType } from '../placeables/catalog';
import type { RowBinding } from './row-binding';
import type { Value } from './rows';
import type { Statement } from './statement';
import type { RouteRules } from './route-rules';

/** Clockwise from the right. A call faces forward, with its inlet behind. */
export type Direction = 0 | 1 | 2 | 3;
export type Block = {
	/** The module this cell holds; its service time comes from the catalog. */
	kind: ModuleType;
	direction: Direction;
	source?: string;
	priority?: boolean;
	/** A read Query may send a refused request out through its Miss lift. */
	refusalOnMiss?: boolean;
	/** Optional deadline from dispatch to receipt, and a specific wired SQL server. */
	waitForReadMs?: number;
	/** SQL commit receipt. An unset Query inherits its service's default. */
	writeAck?: 'local' | 'replica';
	/** A Query set to fetch the whole page the request asks for brings back every row of it, one to a tray. */
	page?: true;
	/** What this Query asks its store. Unset, it does what the request asks: saves a loaded tray, fetches for an empty one. */
	statement?: Statement;
	/** The machines this Query's cables reach. Unset on a platform whose cables name no Query. */
	to?: readonly string[];
	/** Store the supplied related component alongside the written row. */
	copyRelated?: true;
	/** Match the selected ticket fields before limiting rows. Zero requests every match. */
	query?: { field: string; readonly and?: string; limit: number };
	/** Keyed reads can stamp a field from the ticket or a returned row. */
	lookup?: RowBinding;
	/** An author lookup selects followed authors above this audience size. */
	audienceAbove?: number;
	/**
	 * A Router is a strip of `length` cells along its direction, one segment to a cell, numbered from the cell a tray
	 * enters. Each segment turns a tray out of its left side or its right, or passes it straight on to the next; the
	 * last passes it straight out. Its `routes` (on the first segment) choose which of the `2 × length + 1` outlets a
	 * request takes: the left of each cell, then straight on, then the right of each cell.
	 */
	segment?: number;
	length?: number;
	routes?: RouteRules;
	found?: Direction;
	miss?: Direction;
};
export type Grid = readonly (Block | null)[];

export type Stop = 'no-route' | 'no-input' | 'unwired' | 'backwards' | 'no-source' | 'cycle' | 'no-value' | 'already-saved' | 'schema' | 'packet-loss' | 'loose-rows';
/** Why a request stopped on a platform, for the player. */
export const stopText: Record<Stop, string> = {
	'packet-loss': 'The packet was lost on the fiber.',
	'no-route': 'No rule of the Router sends this request to an outlet with a belt on it.',
	schema: 'Query received a package of the wrong type.',
	'no-input': 'Add an Ethernet module to receive requests.',
	unwired: 'The outgoing belt has no connection.',
	backwards: 'The belt meets an output. Turn the inlet toward it.',
	'no-source': 'Connect the Query to storage.',
	cycle: 'A loop sent the pallet back to the same module.',
	'no-value': 'Reply has no receipt or copy.',
	'loose-rows': 'The rows arrived loose. A Pack makes them one page for the Reply.',
	'already-saved': 'Already saved. Send the receipt to Reply.',
};

export interface Call {
	id: number;
	source: string;
	depart: number;
	arrive: number;
	start: number;
	end: number;
	returned: number;
	/** A response can queue below an occupied return table. */
	liftAt: number;
	resume: number;
	value?: string;
	/** Printed package. Routes and matching always use the logical value. */
	cargo?: string;
	found?: boolean;
	/** A negative acknowledgement carries a reply even on the Miss belt. */
	rejected?: boolean;
	/** Position within this Query's result stream. Scalar replies have no position. */
	row?: number;
}
/** One receiver admission. Only the row completing an assembly consumes
 * its strokes. A finished object or receipt needs none. */
export interface PackVisit {
	readonly received: number;
	readonly total: number;
	readonly strokes: number;
	readonly products: readonly string[];
}
export interface Step {
	/** Actual cable departure after any wait for a connection. */
	depart?: number;
	/** Return lift tile of the selected Query outcome. Index stays the inlet. */
	port?: number;
	index: number;
	/** Another row in the same response, with no second inbound trip. */
	returnOnly?: boolean;
	/** When the tray asked for the module. Until the module takes it, the tray stays where it was. */
	arrive: number;
	/** When the module took it: the tray leaves the module before and travels in. Infinity while it still waits. */
	start: number;
	/** When it reached the module's centre, and the module's work on it began. */
	moved: number;
	/** When that work ended. From then the tray rests on the module until the next one takes it. */
	worked: number;
	/** When it left. Infinity while it is still there. */
	end: number;
	out?: Direction;
	call?: Call;
	/** The completed output replaces the last input under the closed jaws. */
	packed?: string;
	pack?: PackVisit;
	merge?: { readonly received: number; readonly total: number; readonly lane?: 0 | 1 };
}
export interface Trace {
	/** A new tray after a split, merge or multi-row answer retains its packet and original Ethernet cell. */
	packet?: number;
	intake?: number;
	/** A write enters the host with a value. A pickup carries only its key. */
	initial?: string;
	/** Catalog cargo shown on the incoming pallet. Routing uses initial. */
	initialCargo?: string;
	id: number;
	key: string;
	at: number;
	steps: Step[];
	end: number;
	value?: string;
	empty?: boolean;
	stop?: Stop;
	/** The deck of a stacked platform the tray crosses, counted from the bottom, when not the bottom one. */
	storey?: number;
}
export const clockwise = [1, 2, 3, 0] as const;
export const opposite = [2, 3, 0, 1] as const;

/** How long a tray takes to travel onto a module of `kind` from the one before, on a platform of CPU speed `speed`. */
export function moduleMove(kind: Block['kind'], speed = 1): number {
	return modules[kind].moveMs / speed;
}
/** How long a module of `kind` works on a tray that has reached it. */
export function moduleWork(kind: Block['kind'], speed = 1): number {
	return modules[kind].workMs / speed;
}

/** How long a stopped tray rides on past its last module before it falls or stalls and bursts. Only the picture. */
export const spillMs = 6;

/** How long a Query's return lift takes to raise an answer onto the deck. */
export function returnDuration(speed = 1): number {
	return returnLiftMs / speed;
}

// Resolve the local outlet from this ticket as it arrives. Mid-stroke
// replay can then follow a turn or diverter before its CPU work ends.
export function routeStep(step: Step, block: Block) {
	if (block.kind === 'ethernet' || block.kind === 'turn' || block.kind === 'merge') step.out = block.direction;
}

/**
 * Chooses the outlet of the Router whose first segment is cell `index`, among `attached`: the outlets with a module
 * to take the tray. `loaded` says whether the tray carries a record. Undefined when its rules allow none of them.
 */
export type OutletPick = (index: number, block: Block, attached: readonly number[], loaded: boolean) => number | undefined;

const stride = (direction: Direction, width: number) => direction === 0 ? 1 : direction === 1 ? width : direction === 2 ? -1 : -width;
/** The cells of a Router of `length` cells whose first segment is `index`, facing `direction`, or undefined when it runs off the deck. */
export function routerCells(index: number, direction: Direction, length: number, width: number, size: number) {
	const cells: number[] = [];
	for (let k = 0, i = index; k < length; k++, i += stride(direction, width)) {
		if (i < 0 || i >= size || (k && (direction === 0 || direction === 2) && Math.floor(i / width) !== Math.floor(index / width))) return;
		cells.push(i);
	}
	return cells;
}
/** The side a Router's segment turns a tray out of: its left, or its right. */
export function routerSide(block: Block, right: boolean): Direction {
	return right ? clockwise[block.direction] : opposite[clockwise[block.direction]];
}
/**
 * The outlets of the Router whose first segment is `index` that lead to a module. A Router of N cells has 2N + 1:
 * outlets 0 to N - 1 leave each segment by its left, outlet N leaves the last straight on, and outlets N + 1 to 2N
 * leave each segment by its right.
 */
export function attachedOutlets(grid: Grid, width: number, index: number, block: Block) {
	const length = block.length ?? 1, cells = routerCells(index, block.direction, length, width, grid.length) ?? [index];
	const attached: number[] = [];
	for (let k = 0; k <= 2 * length; k++) {
		const segment = k < length ? k : k === length ? length - 1 : k - length - 1;
		const out = k === length ? block.direction : routerSide(block, k > length);
		if (typeof coupling(grid, width, cells[Math.min(segment, cells.length - 1)], out) === 'number') attached.push(k);
	}
	return attached;
}

/** The Ethernet module a request comes in at: `intake`, the one its cable plugs into, or else the platform's first. */
export function ethernetIndex(grid: Grid, intake?: number): number | 'no-input' {
	if (intake !== undefined && grid[intake]?.kind === 'ethernet') return intake;
	const index = grid.findIndex(block => block?.kind === 'ethernet');
	return index === -1 ? 'no-input' : index;
}

/** A module a tray enters only from behind, because it may send the tray out of a side: a Query, a Router segment or a Splitter. */
export function isFork(block: Block | null | undefined): block is Block & { kind: 'query' | 'router' | 'splitter' } {
	return block?.kind === 'query' || block?.kind === 'router' || block?.kind === 'splitter';
}

export function isSplitter(block: Block | null | undefined) {
	return block?.kind === 'splitter';
}

/** The way a Query or a Splitter sends a result out: by default a match left and a miss straight ahead. */
export function exitFor(block: Block, found: boolean): Direction {
	if (block.kind === 'query') {
		const right = clockwise[block.direction];
		const hit = block.found === opposite[right] ? opposite[right] : right;
		return found || block.miss === hit ? hit : opposite[hit];
	}
	return found ? block.found ?? clockwise[opposite[block.direction]] : block.miss ?? block.direction;
}

/** Both outcomes can use the same physical lift. A miss stays a miss,
 * and a rejected write still carries its negative acknowledgement. */
export function sharedLift(block: Block) {
	return block.kind === 'query' && exitFor(block, true) === exitFor(block, false);
}

export function neighbor(index: number, dir: Direction, width: number, size: number) {
	if (index < 0 || index >= size || width < 1) return -1;
	if (dir === 0) return index % width < width - 1 && index + 1 < size ? index + 1 : -1;
	if (dir === 2) return index % width > 0 ? index - 1 : -1;
	const next = dir === 1 ? index + width : index - width;
	return next >= 0 && next < size ? next : -1;
}

export function perimeter(index: number, width: number, size: number) {
	return index >= 0 && index < size && (index < width || index >= size - width ||
		index % width === 0 || index % width === width - 1);
}

/** Face out from the work area. The first tile on the left sends,
 * followed clockwise around the rim by the two return wells. */
export function wall(index: number, width: number, size: number): Direction | undefined {
	if (!perimeter(index, width, size)) return;
	const x = index % width;
	if (index < width && x + 2 < width) return 3;
	if (x === width - 1 && index + 2 * width < size) return 0;
	if (index >= size - width && x >= 2) return 1;
	if (x === 0 && index >= 2 * width) return 2;
}

export function returnTile(index: number, direction: Direction, side: Direction, width: number) {
	const along = clockwise[direction];
	const stride = along === 0 ? 1 : along === 1 ? width : along === 2 ? -1 : -width;
	return index + (along === side ? 1 : 2) * stride;
}

/** Each Query is saved once at the send well. Reserve both adjacent
 * tiles even if a result never comes back on that side. */
export function tileOwners(grid: Grid, width: number) {
	if (!Number.isInteger(width) || width < 1 || grid.length % width) return;
	const owners = grid.map((_, i) => i);
	for (const [i, block] of grid.entries()) {
		if (block?.kind === 'ethernet' && !perimeter(i, width, grid.length)) return;
		if (block?.kind !== 'query') continue;
		if (wall(i, width, grid.length) !== block.direction) return;
		const near = clockwise[block.direction];
		for (const side of [near, opposite[near]]) {
			const j = returnTile(i, block.direction, side, width);
			if (grid[j] || owners[j] !== j) return;
			owners[j] = i;
		}
	}
	return owners;
}

/** Shared by the simulation and the conveyor fitter. A touching pair of
 * outputs cannot exchange a pallet, even when both sockets are occupied. */
export function coupling(grid: Grid, width: number, index: number, out: Direction) {
	const from = grid[index];
	if (isFork(from) && out === opposite[from.direction]) return 'backwards';
	if (from?.kind === 'query') {
		index = returnTile(index, from.direction, out, width);
		out = opposite[from.direction];
	}
	const next = neighbor(index, out, width, grid.length);
	const block = grid[next];
	if (!block) return 'unwired';
	if (block.kind === 'ethernet' || ((block.kind === 'turn' || block.kind === 'pack' || block.kind === 'merge') && opposite[out] === block.direction)
		|| (isFork(block) && out !== block.direction)) return 'backwards';
	return next;
}

/**
 * The lane of a Merge a tray takes, by the way it moves as it comes in: from either side it takes the seat on that
 * side, and from behind the one a tray from the side would not.
 */
export function mergeLane(grid: Grid, width: number, index: number, entry: Direction): 0 | 1 {
	const near = clockwise[grid[index]!.direction];
	if (entry === near) return 0;
	if (entry === opposite[near]) return 1;
	const side = neighbor(index, near, width, grid.length);
	return side >= 0 && (grid[side] || tileOwners(grid, width)?.[side] !== side) ? 0 : 1;
}

/** A live host uses a set. A checkpointed request can carry its path as plain data. */
export function nextModule(grid: Grid, width: number, index: number, out: Direction,
	visited: ReadonlySet<number> | readonly number[]): number | 'unwired' | 'backwards' | 'cycle' {
	const next = coupling(grid, width, index, out);
	if (typeof next !== 'number') return next;
	const seen = 'has' in visited ? visited.has(next) : visited.includes(next);
	return seen ? 'cycle' : next;
}

/**
 * Where a walk ends: at a Query that must hear back from storage (`list` when it is set to fetch the whole page,
 * every row), at a Splitter that sends a second tray another way, at a Merge where the two meet again, at a Reply
 * (`empty` for one that answers without a record), or stopped with a reason.
 */
export type WalkEnd = { readonly call: number; readonly list?: true } | { readonly split: number } | { readonly merge: number }
	| { readonly reply: number; readonly empty?: true } | { readonly stop: Stop | 'unsupported' };
/**
 * Where a stretch starts: at the Ethernet module on cell `ethernet` (the one the request's cable plugs into), out of a
 * Query that heard back (`found` whether storage had the row), out of a Splitter by its first or second exit, or out of a Merge.
 */
export type WalkStart = { readonly ethernet?: number } | { readonly call: number; readonly found: boolean }
	| { readonly split: number; readonly way: 0 | 1 } | { readonly merge: number };

/**
 * The modules a tray crosses on a platform, from an Ethernet module or from where the last stretch ended, until
 * it reaches the next Query, Splitter or Merge, the Reply or a stop. `value` is what the tray carries, and `pick`
 * chooses each Router's outlet (unset, the first outlet with a belt on it). `visited` is the tray's path so far, plain data so a saved run can resume
 * it. `pack` counts the cells up to and through the first Pack on the way: several rows of one answer each cross
 * those, and leave the Pack as one page. This is the one routing rule for every service that runs a platform's modules.
 */
export function walkModules(grid: Grid, width: number, visited: readonly number[], value: string | undefined,
	from: WalkStart = {}, pick?: OutletPick):
	{ cells: number[]; outs: (Direction | undefined)[]; side?: Direction; pack?: number; end: WalkEnd } {
	const cells: number[] = [], outs: (Direction | undefined)[] = [];
	if (!tileOwners(grid, width)) return { cells, outs, end: { stop: 'unwired' } };
	const path = [...visited];
	let index: number, out: Direction | undefined, pack: number | undefined;
	/** The outlet the Router the tray is crossing chose for it. */
	let outlet = 0;
	const side = 'call' in from ? exitFor(grid[from.call]!, from.found)
		: 'split' in from ? exitFor(grid[from.split]!, from.way === 0) : 'merge' in from ? grid[from.merge]!.direction : undefined;
	const done = (end: WalkEnd) => ({ cells, outs, side, pack, end });
	if ('call' in from || 'split' in from || 'merge' in from) {
		index = 'call' in from ? from.call : 'split' in from ? from.split : from.merge;
		out = side;
	} else {
		const intake = ethernetIndex(grid, from.ethernet);
		if (typeof intake !== 'number') return done({ stop: intake });
		index = intake;
	}
	for (;;) {
		if (out === undefined) {
			cells.push(index);
			outs.push(undefined);
			path.push(index);
			const block = grid[index]!;
			const packs = block.kind === 'pack';
			if (block.kind === 'query' && cells.length > 1) return done(block.page ? { call: index, list: true } : { call: index });
			if (block.kind === 'reply') return done({ reply: index });
			if (block.kind === 'empty') return done({ reply: index, empty: true });
			if (isSplitter(block)) return done({ split: index });
			if (block.kind === 'merge') return done({ merge: index });
			if (packs) pack ??= cells.length;
			else if (block.kind !== 'ethernet' && block.kind !== 'turn' && block.kind !== 'router') return done({ stop: 'unsupported' });
			if (block.kind === 'router') {
				// The first segment chooses the outlet; each segment then turns the tray out at it or passes it on.
				if (!block.segment) {
					const attached = attachedOutlets(grid, width, index, block);
					const chosen = pick ? pick(index, block, attached, value !== undefined) : attached[0];
					if (chosen === undefined) return done({ stop: 'no-route' });
					outlet = chosen;
				}
				const segment = block.segment ?? 0;
				out = outlet === segment ? routerSide(block, false) : outlet === (block.length ?? 1) + 1 + segment ? routerSide(block, true) : block.direction;
			} else {
				const step: Step = { index, arrive: 0, start: 0, moved: 0, worked: 0, end: 0 };
				routeStep(step, block);
				out = step.out ?? (packs ? block.direction : undefined);
			}
			if (out === undefined) return done({ stop: 'unwired' });
			// The tray leaves this way, whether or not anything takes it on the other side.
			outs[outs.length - 1] = out;
		}
		const next = nextModule(grid, width, index, out, path);
		if (typeof next !== 'number') return done({ stop: next });
		index = next;
		out = undefined;
	}
}
