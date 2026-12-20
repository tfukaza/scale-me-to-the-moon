import { FiniteRun } from '../engine/finite-run';
import { modules, type ModuleType } from '../placeables/catalog';
import { Traffic, messageHopMs, type Packet } from '../traffic';
import { LockTable } from './locks';
import { Reservations } from './reservations';
import { RowStore } from './rows';
import { meetsRevision, type RevisionCheck } from './observed-revision';
import type { RowBinding } from './row-binding';
import type { Value } from './rows';
import type { CollectionFitting, CollectionAssemblyVisit, ResultLabel } from './collection-assembly';

/** Clockwise from the right. A call faces forward, with its inlet behind. */
export type Direction = 0 | 1 | 2 | 3;
export type Block = {
	/** The roof module this cell holds; its service time comes from the catalog. */
	kind: ModuleType;
	direction: Direction;
	/** A Pack chassis can fit a typed assembly recipe. */
	assembly?: CollectionFitting;
	/** A completed Call or Assembler can stamp one named result. */
	resultLabel?: ResultLabel;
	source?: string;
	priority?: boolean;
	/** A read Call may send a refused request out through its Miss lift. */
	refusalOnMiss?: boolean;
	/** Optional deadline from dispatch to receipt, and a specific wired SQL server. */
	waitForReadMs?: number;
	/** SQL commit receipt. An unset Call inherits its service's default. */
	writeAck?: 'local' | 'replica';
	/** The machines this Call's cables reach. Unset on a platform whose cables name no Call. */
	to?: readonly string[];
	/** Store the supplied related component alongside the written row. */
	copyRelated?: true;
	target?: string;
	/** Match the selected ticket fields before limiting rows. Zero requests every match. */
	query?: { field: string; readonly and?: string; limit: number };
	/** Keyed reads can stamp a field from the ticket or a returned row. */
	lookup?: RowBinding;
	/** An author lookup selects followed authors above this audience size. */
	audienceAbove?: number;
	/** An unconfigured filter tests presence. An empty string is a value. */
	match?: string;
	condition?: 'known-revision' | 'multiple-rows' | 'headline-requested';
	/** Old layouts and admitted checkpoints encoded Splitter on a Filter. */
	split?: true;
	found?: Direction;
	miss?: Direction;
};
export type Grid = readonly (Block | null)[];

/** The Intake buffer holds a ticket after arrival and before its first booking. */
export function waitingIntake(grid: Grid, trace: Trace, at: number) {
	const first = trace.steps[0];
	return first && grid[first.index]?.kind === 'in' && first.arrive <= at && at < first.start
		? first.index : undefined;
}

export type Stop = 'no-input' | 'multiple-inputs' | 'unwired' | 'backwards' | 'no-source' | 'cycle' | 'no-value' | 'already-saved' | 'schema' | 'packet-loss' | 'loose-rows';
/** Why a request stopped on a platform, for the player. */
export const stopText: Record<Stop, string> = {
	'packet-loss': 'The packet was lost on the fiber.',
	schema: 'Call received a package of the wrong type.',
	'no-input': 'Add an intake to receive requests.',
	'multiple-inputs': 'Keep just one intake.',
	unwired: 'The outgoing belt has no connection.',
	backwards: 'The belt meets an output. Turn the inlet toward it.',
	'no-source': 'Connect the Call to storage.',
	cycle: 'A loop sent the pallet back to the same module.',
	'no-value': 'Reply has no receipt or copy.',
	'loose-rows': 'The rows arrived loose. A Pack makes them one page for the Reply.',
	'already-saved': 'Already saved. Send the receipt to Reply.',
};

export interface CallRefusal {
	readonly detail: string;
	readonly pool?: string;
}
export interface TrainCar {
	readonly row: number;
	readonly packet: number;
	readonly value: string;
	readonly cargo?: string;
	/** A successful zero-row response crosses the wire without adding a row. */
	readonly empty?: true;
	readonly depart: number;
	wireDropped?: true;
	arrived?: number;
	roofAt?: number;
	raisedAt?: number;
	beltEnd?: number;
}
export interface TrainTrace {
	readonly id: number;
	readonly total: number;
	readonly at: number;
	readonly cars: TrainCar[];
	port?: number;
	direction?: Direction;
	end?: number;
	failed?: boolean;
}
export interface Call {
	revision?: number;
	lookup?: RowBinding & { value?: Value; keys?: Value[]; input?: (Value | null)[]; matches?: number; examined?: number;
		queries?: number; packets?: number; received?: number; receivedKeys?: Value[]; page?: true; embedded?: true };
	refusal?: CallRefusal;
	timeout?: { readonly ms: number; readonly target: string };
	target?: string;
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
	resultLabel?: ResultLabel;
	resultLabelError?: string;
	/** Printed package. Routes and matching always use the logical value. */
	cargo?: string;
	found?: boolean;
	/** A negative acknowledgement carries a reply even on the Miss belt. */
	rejected?: boolean;
	/** Position within this Call's result stream. Scalar replies have no position. */
	row?: number;
	/** When the departing pallet clears the lift for another response. */
	cleared?: number;
	train?: TrainTrace;
}
export interface BeltMove {
	readonly start: number;
	readonly end: number;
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
	/** Return lift tile of the selected Call outcome. Index stays the inlet. */
	port?: number;
	index: number;
	/** Another row in the same response, with no second inbound trip. */
	returnOnly?: boolean;
	arrive: number;
	start: number;
	end: number;
	/** CPU work has finished but the next conveyor is occupied. */
	blockedAt?: number;
	out?: Direction;
	call?: Call;
	/** A remote accepted the outbound leg, but no pallet came back. */
	unanswered?: Pick<Call, 'source' | 'depart' | 'arrive' | 'lookup' | 'train'>;
	/** Repeated key probes can return more than one train through this Call. */
	trains?: TrainTrace[];
	/** Travel between the return lift and the receiving machine. */
	belt?: BeltMove[];
	/** The completed output replaces the last input under the closed jaws. */
	packed?: string;
	pack?: PackVisit;
	assembly?: CollectionAssemblyVisit;
	merge?: { readonly received: number; readonly total: number; readonly lane?: 0 | 1 };
	matched?: boolean;
	/** The value presented to an exact-match Filter, even when the pallet is diverted. */
	valueCheck?: { expected: string; received?: string };
	/** The actual comparison on a revision Filter, for inspection and replay. */
	revisionCheck?: RevisionCheck;
	revisionKind?: 'headline';
}
export interface Trace {
	minimumRevision?: number;
	/** A write enters the host with a value. A pickup carries only its key. */
	initial?: string;
	/** Catalog cargo shown on the incoming pallet. Routing uses initial. */
	initialCargo?: string;
	/** A routing stamp on the envelope is independent of its payload. */
	stamp?: string;
	id: number;
	key: string;
	at: number;
	steps: Step[];
	end: number;
	value?: string;
	empty?: boolean;
	stop?: Stop;
	replyTrain?: TrainTrace;
	/** The lane of the Merge this tray is heading for, when another tray of its request waits there. */
	mergeLane?: 0 | 1;
	/** The tray waits in a Merge for the other tray of its request. */
	parkedAtMerge?: boolean;
	/** The two trays a Merge joined into this one, the waiting one first. */
	mergeInputs?: readonly Trace[];
}

type Entry = { key: string; value: string };
type Source = { id: string; rows: readonly Entry[]; unitMs: number };
export const clockwise = [1, 2, 3, 0] as const;
export const opposite = [2, 3, 0, 1] as const;
const resumeMs = 5;
const beltMs = 12;
/** One half-tile pallet fits between adjacent tile centers. */
export const beltPitch = 1 / 2;
const palletSpan = 1 / 2;

export function moduleDuration(kind: Block['kind'], speed = 1): number {
	return modules[kind].durationMs / speed;
}

/** How long a stopped tray rides on past its last module before it falls or stalls and bursts. Only the picture. */
export const spillMs = 6;

export function returnDuration(speed = 1): number {
	return resumeMs / speed;
}

function matches(block: Block, stamp: string | undefined, value: string | undefined, revisions?: RevisionCheck): boolean {
	if (block.condition === 'known-revision') return revisions !== undefined && meetsRevision(revisions);
	const field = block.source === 'stamp' ? stamp : value;
	return block.match === undefined ? field !== undefined : field === block.match;
}

// Resolve the local outlet from this ticket as it arrives. Mid-stroke
// replay can then follow a turn or diverter before its CPU work ends.
export function routeStep(step: Step, block: Block, stamp?: string, value?: string, revisions?: RevisionCheck, rows?: number,
	headlineRequested?: boolean) {
	if (block.kind === 'in' || block.kind === 'turn' || block.kind === 'query' || block.kind === 'merge') step.out = block.direction;
	if (block.kind === 'filter' && !isSplitter(block)) {
		if (block.condition === 'known-revision') step.revisionCheck = revisions;
		else if (block.match !== undefined)
			step.valueCheck = { expected: block.match, received: block.source === 'stamp' ? stamp : value };
		if (block.condition === 'multiple-rows') {
			step.valueCheck = { expected: '2 or more', received: rows === undefined ? undefined : String(rows) };
			step.matched = rows !== undefined && rows > 1;
		} else if (block.condition === 'headline-requested') {
			step.valueCheck = { expected: 'Headline', received: headlineRequested ? 'Headline' : 'Posts only' };
			step.matched = headlineRequested === true;
		} else step.matched = matches(block, stamp, value, revisions);
		step.out = exitFor(block, step.matched);
	}
}

export function intakeIndex(grid: Grid): number | 'multiple-inputs' | 'no-input' {
	let index = -1;
	for (let i = 0; i < grid.length; i++) {
		if (grid[i]?.kind !== 'in') continue;
		if (index !== -1) return 'multiple-inputs';
		index = i;
	}
	return index === -1 ? 'no-input' : index;
}

export function isRouter(block: Block | null | undefined): block is Block & { kind: 'read' | 'filter' | 'splitter' } {
	return block?.kind === 'read' || block?.kind === 'filter' || block?.kind === 'splitter';
}

export function isSplitter(block: Block | null | undefined) {
	return block?.kind === 'splitter' || (block?.kind === 'filter' && block.split === true);
}

/** By default, send a match left and a miss straight ahead. */
export function exitFor(block: Block, found: boolean): Direction {
	if (block.kind === 'read') {
		const right = clockwise[block.direction];
		const hit = block.found === opposite[right] ? opposite[right] : right;
		return found || block.miss === hit ? hit : opposite[hit];
	}
	return found ? block.found ?? clockwise[opposite[block.direction]] : block.miss ?? block.direction;
}

/** Both outcomes can use the same physical lift. A miss stays a miss,
 * and a rejected write still carries its negative acknowledgement. */
export function sharedLift(block: Block) {
	return block.kind === 'read' && exitFor(block, true) === exitFor(block, false);
}

export function swapExits(block: Block) {
	const found = exitFor(block, true), miss = exitFor(block, false);
	return sharedLift(block) ? { found: opposite[found], miss: opposite[found] } : { found: miss, miss: found };
}

export function toggleLift(block: Block) {
	const found = exitFor(block, true);
	return { found, miss: sharedLift(block) ? opposite[found] : found };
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

/** Each Call is saved once at the send well. Reserve both adjacent
 * tiles even if a result never comes back on that side. */
export function tileOwners(grid: Grid, width: number) {
	if (!Number.isInteger(width) || width < 1 || grid.length % width) return;
	const owners = grid.map((_, i) => i);
	for (const [i, block] of grid.entries()) {
		if (block?.kind === 'in' && !perimeter(i, width, grid.length)) return;
		if (block?.kind !== 'read') continue;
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
	if (isRouter(from) && out === opposite[from.direction]) return 'backwards';
	if (from?.kind === 'read') {
		index = returnTile(index, from.direction, out, width);
		out = opposite[from.direction];
	}
	const next = neighbor(index, out, width, grid.length);
	const block = grid[next];
	if (!block) return 'unwired';
	if (block.kind === 'in' || ((block.kind === 'turn' || block.kind === 'pack' || block.kind === 'query' || block.kind === 'merge') && opposite[out] === block.direction)
		|| (isRouter(block) && out !== block.direction)) return 'backwards';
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

/** A split uses two independently connected outlets on the existing diverter. */
export function splitPaths(grid: Grid, width: number, index: number, visited: readonly number[]) {
	const block = grid[index]!;
	const first = exitFor(block, true), second = exitFor(block, false);
	if (first === second) return 'unwired';
	const a = nextModule(grid, width, index, first, visited), b = nextModule(grid, width, index, second, visited);
	if (typeof a !== 'number') return a;
	if (typeof b !== 'number') return b;
	return [{ direction: first, target: a }, { direction: second, target: b }] as const;
}

/**
 * Where a walk ends: at a Call that must hear back from storage (`list` when a Query Builder before it asked for
 * every row), at a Splitter that sends a second tray another way, at a Merge where the two meet again, at a Reply
 * (`empty` for one that answers without a record), or stopped with a reason.
 */
export type WalkEnd = { readonly call: number; readonly list?: true } | { readonly split: number } | { readonly merge: number }
	| { readonly reply: number; readonly empty?: true } | { readonly stop: Stop | 'unsupported' };
/**
 * Where a stretch starts when not at the In: out of a Call that heard back (`found` whether storage had the row),
 * out of a Splitter by its first or second exit, or out of a Merge.
 */
export type WalkStart = { readonly call: number; readonly found: boolean } | { readonly split: number; readonly way: 0 | 1 }
	| { readonly merge: number };

/**
 * The modules a tray crosses on a platform, from the In (`from` unset) or from where the last stretch ended, until
 * it reaches the next Call, Splitter or Merge, the Reply or a stop. `value` is what
 * the tray carries, which a Filter tests. `visited` is the tray's path so far, plain data so a saved run can resume
 * it. `pack` counts the cells up to and through the first Pack on the way: several rows of one answer each cross
 * those, and leave the Pack as one page. This is the one routing rule for every service that runs a platform's modules.
 */
export function walkModules(grid: Grid, width: number, visited: readonly number[], value: string | undefined,
	from?: WalkStart):
	{ cells: number[]; outs: (Direction | undefined)[]; side?: Direction; pack?: number; end: WalkEnd } {
	const cells: number[] = [], outs: (Direction | undefined)[] = [];
	if (!tileOwners(grid, width)) return { cells, outs, end: { stop: 'unwired' } };
	const path = [...visited];
	let index: number, out: Direction | undefined, pack: number | undefined;
	// A Query Builder on the way makes the next Call ask for every row.
	let list = false;
	const side = !from ? undefined : 'call' in from ? exitFor(grid[from.call]!, from.found)
		: 'split' in from ? exitFor(grid[from.split]!, from.way === 0) : grid[from.merge]!.direction;
	const done = (end: WalkEnd) => ({ cells, outs, side, pack, end });
	if (from) {
		index = 'call' in from ? from.call : 'split' in from ? from.split : from.merge;
		out = side;
	} else {
		const intake = intakeIndex(grid);
		if (typeof intake !== 'number') return done({ stop: intake });
		index = intake;
	}
	for (;;) {
		if (out === undefined) {
			cells.push(index);
			outs.push(undefined);
			path.push(index);
			const block = grid[index]!;
			const packs = block.kind === 'pack' && !block.assembly;
			if (block.kind === 'read' && cells.length > 1) return done(list ? { call: index, list: true } : { call: index });
			if (block.kind === 'reply') return done({ reply: index });
			if (block.kind === 'empty') return done({ reply: index, empty: true });
			if (isSplitter(block)) return done({ split: index });
			if (block.kind === 'merge') return done({ merge: index });
			if (block.kind === 'query') list = true;
			else if (packs) pack ??= cells.length;
			else if (block.kind !== 'in' && block.kind !== 'turn' && block.kind !== 'filter') return done({ stop: 'unsupported' });
			const step = { index, arrive: 0, start: 0, end: 0 } as Step;
			routeStep(step, block, undefined, value);
			out = step.out ?? (packs ? block.direction : undefined);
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

export interface GridProgram {
	readonly grid: Grid;
	readonly width: number;
	/** Relative clock rate for local instructions only. */
	readonly speed?: number;
}

/** An empty collection can answer a list request. A missing scalar cannot. */
type Response = Pick<Call, 'arrive' | 'start' | 'end' | 'value' | 'cargo' | 'row' | 'found' | 'rejected' | 'revision'> & { emptyPage?: boolean };
export interface GridIO {
	work(arrive: number, duration: number, index: number): number;
	/** Release the send lift once on arrival. Respond at each row's return,
	 * or once without a value for a miss. */
	call(id: number, source: string, release: () => void, respond: (result: Response | Stop) => Trace,
		index: number, value: string | undefined, trace: Trace, query?: Block['query']): void;
	fork?(child: Trace, parent: Trace): void;
	/** A held row frees the press. Only the last row carries the result. */
	pack?(value: string, trace: Trace): { output?: string; work: number; visit: PackVisit } | undefined;
	reply(value: string | undefined, delivered: (ok: boolean) => void, trace: Trace): void;
	stop(reason: Stop, trace: Trace): void;
}

interface Branch {
	trace: Trace;
	visited: Set<number>;
	answered: boolean;
	revision?: number;
	emptyPage?: boolean;
	query?: Block['query'];
}

/** One set of physical contacts per host, shared by all callers. Transport
 * and service are supplied by the installed host on this same clock. */
export function gridHost(run: FiniteRun, { grid, width, speed = 1 }: GridProgram) {
	if (!Number.isFinite(speed) || speed <= 0) throw new RangeError('Invalid processor speed');
	if (!tileOwners(grid, width)) throw new RangeError('Intake and all three Call tiles must fit on the rim');
	const slots = new LockTable<(at: number) => void>();
	const blocked = new Map<string, string>();
	const input = (i: number) => 'in:' + i;
	const output = (i: number) => 'return:' + i;
	function release(slot: string, at: number) {
		slots.release(slot)?.(at);
	}
	function admit(slot: string, at: number, take: (at: number) => void) {
		if (slots.acquire(slot, take)) take(at);
	}
	const intake = intakeIndex(grid);

	function receive(trace: Trace, io: GridIO) {
		const root: Branch = { trace, visited: new Set(), answered: false };
		function stop({ trace }: Branch, end: number, reason: Stop) {
			trace.end = end;
			trace.stop = reason;
			io.stop(reason, trace);
		}
		// Never hold CPU while waiting for the next physical contact. A
		// blocked pallet stays on its own table and propagates pressure
		// upstream. Reads have separate inlet and reply positions.
		function transfer(branch: Branch, step: Step, slot: string, target: string, take: (at: number) => void) {
			if (slots.held(target)) {
				// Two paths may form a closed wait before either pallet
				// individually revisits a machine.
				for (let s: string | undefined = target; s; s = blocked.get(s)) {
					if (s === slot) {
						stop(branch, step.end, 'cycle');
						release(slot, step.end);
						return;
					}
				}
				blocked.set(slot, target);
				step.blockedAt ??= step.end;
			}
			admit(target, step.end, at => {
				blocked.delete(slot);
				take(at);
			});
		}
		function forward(branch: Branch, step: Step, out: Direction, value?: string) {
			step.out = step.port === undefined ? out : opposite[grid[step.index]!.direction];
			const slot = step.port !== undefined ? output(step.port) : input(step.index);
			const next = nextModule(grid, width, step.index, out, branch.visited);
			if (typeof next !== 'number') {
				stop(branch, step.end, next);
				release(slot, step.end);
				return;
			}
			const deliver = (held: string) => {
				transfer(branch, step, held, input(next), at => {
					step.end = at;
					release(held, at);
					enter(branch, next, at, value);
				});
			};
			const call = step.call;
			if (call?.row === undefined) return deliver(slot);

			// One half-tile row can wait at the joint. Keep the returning
			// lift locked until the pallet has cleared its rising platform.
			const seat = 'belt:' + step.port;
			transfer(branch, step, slot, seat, start => {
				const end = start + beltMs / speed;
				step.belt = [{ start, end }];
				call.cleared = start + (end - start) * palletSpan / beltPitch;
				run.schedule(call.cleared, at => release(slot, at));
				run.schedule(end, () => {
					step.end = end;
					deliver(seat);
				});
			});
		}
		function read(parent: Branch, intake: Step, block: Block, value?: string) {
			const { source } = block;
			const { index, end: depart } = intake;
			let arrival = depart;
			const reset = () => {
				arrival = run.engine.now;
				release(input(index), arrival);
			};
			if (source === undefined) {
				stop(parent, depart, 'no-source');
				reset();
				return;
			}
			const id = run.engine.allocateId();
			const query = parent.query ?? block.query;
			parent.query = undefined;
			const prefix = parent.visited.size;
			let first = true;
			io.call(id, source, reset, result => {
				const returned = run.engine.now;
				let branch = parent, step = intake;
				if (!first) {
					step = { index, returnOnly: true, arrive: returned, start: returned, end: returned };
					const child: Trace = {
						id: run.engine.allocateId(), key: parent.trace.key, stamp: parent.trace.stamp, minimumRevision: parent.trace.minimumRevision, at: returned, steps: [step], end: returned,
					};
					// A late row inherits the route up to this call, even when
					// the first row has already visited downstream modules.
					branch = { trace: child, visited: new Set([...parent.visited].slice(0, prefix)), answered: false };
					io.fork?.(child, parent.trace);
				}
				first = false;
				if (typeof result === 'string') {
					// An unwired port releases immediately. A later release
					// proves a send even when there is no return reservation.
					if (step === intake && arrival > depart) step.unanswered = { source, depart, arrive: arrival };
					stop(branch, returned, result);
					return branch.trace;
				}
				const side = exitFor(block, result.found ?? (result.value !== undefined));
				const port = returnTile(index, block.direction, side, width);
				step.port = port;
				admit(output(port), returned, liftAt => {
					const duration = returnDuration(speed);
					const resume = io.work(liftAt, duration, index);
					const { emptyPage, ...response } = result;
					branch.answered = result.found !== false || !!emptyPage || !!result.rejected;
					branch.emptyPage = emptyPage;
					branch.revision = result.revision;
					step.call = { id, source, depart, ...response, returned, liftAt, resume };
					step.end = resume + duration;
					run.schedule(step.end, () => forward(branch, step, side, result.value));
				});
				return branch.trace;
			}, index, value, parent.trace, query);
		}
		function enter(branch: Branch, index: number, arrive: number, value?: string) {
			branch.visited.add(index);
			const { trace } = branch;
			const block = grid[index]!;
			if (isSplitter(block) || block.kind === 'merge') {
				stop(branch, arrive, 'schema');
				release(input(index), arrive);
				return;
			}
			const pack = block.kind === 'pack' && !block.assembly && branch.answered && value !== undefined
				? io.pack?.(value, trace) : undefined;
			const duration = (moduleDuration(block.kind) + (pack?.work ?? 0)) / speed;
			const start = io.work(arrive, duration, index);
			const step: Step = { index, arrive, start, end: start + duration };
			routeStep(step, block, trace.stamp, value, block.condition === 'known-revision' && branch.answered && (value !== undefined || branch.emptyPage)
				? { minimum: trace.minimumRevision, returned: branch.revision } : undefined);
			if (pack) step.pack = pack.visit;
			trace.steps.push(step);
			run.schedule(step.end, end => {
				if (block.kind === 'query') branch.query = block.query;
				if (step.out !== undefined) return forward(branch, step, step.out, value);
				if (block.kind === 'pack') {
					branch.query = undefined;
					if (pack?.output !== undefined) {
						step.packed = pack.output;
						return forward(branch, step, block.direction, pack.output);
					}
					if (!pack) stop(branch, end, 'schema');
					else trace.end = end;
					release(input(index), end);
					return;
				}
				if (block.kind === 'read') return read(branch, step, block, value);
				if (block.kind === 'reply' && (!branch.answered || (value === undefined && !branch.emptyPage))) {
					stop(branch, end, 'no-value');
					release(input(index), end);
					return;
				}
				io.reply(block.kind === 'empty' ? undefined : value, ok => {
					const delivered = run.engine.now;
					if (!ok) stop(branch, delivered, 'unwired');
					else {
						trace.end = delivered;
						if (block.kind === 'empty' || branch.emptyPage) trace.empty = true;
						else trace.value = value;
					}
					release(input(index), delivered);
				}, trace);
			});
		}
		const arrive = run.engine.now;
		if (typeof intake !== 'number') return stop(root, arrive, intake);
		admit(input(intake), arrive, at => enter(root, intake, at, trace.initial));
	}
	return {
		receive,
		intake: () => typeof intake === 'number' && slots.held(input(intake)) ? 1 + slots.waiting(input(intake)) : 0,
	};
}

/** One shared application CPU. A read releases it until that call's own
 * return crosses the wire. Each source has a single indexed disk lane. */
export function runGrid(grid: Grid, width: number, sources: readonly Source[],
	requests: readonly { key: string; at: number }[], seed: number) {
	const run = new FiniteRun(seed);
	const traffic = new Traffic();
	const cpu = new Reservations<number>();
	const disks = new Reservations<string>();
	const host = gridHost(run, { grid, width });
	const stores = new Map<string, { rows: RowStore<Entry>; unitMs: number }>();
	for (const { id, rows, unitMs } of sources) {
		const table = RowStore.keyed<Entry>('key', undefined, 1);
		for (const row of rows) table.seed(row);
		stores.set(id, { rows: table, unitMs });
	}
	function send(packet: Packet, from: string, to: string, at: number, reply: boolean, receive: (at: number) => void) {
		if (reply) traffic.countReply(from + '>' + to);
		else traffic.count(from + '>' + to);
		traffic.leg(packet, from, to, at, at + messageHopMs, reply);
		run.schedule(at + messageHopMs, receive);
	}

	const traces = requests.map(({ key, at }) => {
		const packet: Packet = { id: run.engine.allocateId(), kind: 'read', key };
		const trace: Trace = { id: packet.id, key, at, steps: [], end: at };
		run.schedule(at, () => send(packet, 'client', 'node', at, false, () => host.receive(trace, {
			work(arrive, duration) {
				const start = cpu.reserve(0, arrive, duration);
				traffic.stay(packet, 'node', arrive, start, start + duration);
				return start;
			},
			call(id, source, release, respond) {
				const store = stores.get(source);
				if (!store) {
					release();
					return respond('no-source');
				}
				const call: Packet = { id, kind: 'read', key };
				send(call, 'node', source, run.engine.now, false, arrive => {
					release();
					const plan = store.rows.read({ field: 'key', value: key, order: [], limit: 1 });
					const cost = plan.work[0] * store.unitMs;
					const start = disks.reserve(source, arrive, cost);
					const end = start + cost;
					traffic.stay(call, source, arrive, start, end);
					run.schedule(end, () => send(call, 'node', source, end, true, returned => {
						traffic.end(id, returned, false);
						respond({ arrive, start, end, value: plan.found[0]?.value });
					}));
				});
			},
			reply(_, delivered) {
				send(packet, 'client', 'node', run.engine.now, true, at => {
					traffic.end(packet.id, at, false);
					delivered(true);
				});
			},
			stop() { traffic.end(packet.id, run.engine.now, true); },
		})));
		return trace;
	});
	run.finish();
	for (const trace of traces) traffic.advance(trace.end);
	traffic.roll();
	return { traces, traffic };
}
