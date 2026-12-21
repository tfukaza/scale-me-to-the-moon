import type { Point } from '../../game/polyline';
import { modules } from '../../game/placeables/catalog';
import { clockwise, isFork, neighbor, opposite, tileOwners, type Block, type Call, type Direction, type Grid, type Step, type Trace } from '../../game/resources/module-grid';

/**
 * Where each tray on a server platform is, and what its module is doing to it, at one moment of the playhead.
 *
 * Everything here is read from the record the simulation wrote (`Step` in `module-grid.ts`): a tray travels onto a
 * module from `start` to `moved`, the module works on it until `worked`, and it rests there until `end`, when the
 * next module takes it. Nothing here keeps a clock or guesses a duration, so the same playhead gives the same
 * picture at any speed, and a change to a module's time in the catalog needs no change here.
 */

/** The fields and row limits a query module can be set to. */
export interface QueryOptions {
	readonly fields: readonly { key: string; label: string; cargo?: string }[];
	readonly limits: readonly number[];
}

/** A tray at one moment, in art pixels from the centre of cell `index`. Positive lift is up. */
export interface GridMotion {
	index: number;
	x: number;
	y: number;
	lift: number;
	/** How far the Pack's hatch stands open under a row it is filing, from 0 to 1. */
	filing?: number;
	/** A stopped tray past its last module: riding on, falling off an empty edge, or stalled on a module that refuses it. */
	spilling?: 'slide' | 'fall' | 'stall';
	value?: string;
	receipt?: boolean;
	/** How far the tray has come onto the module it is entering: 0 at the centre of the one before, 1 at this one's. */
	progress?: number;
}

/** A moving part of the module on cell `index`. */
export interface Drive {
	index: number;
	part: string;
	/** How far through its stroke the part is: 0 at rest, 1 at the end. The painter picks the pose of its strip. */
	stroke: number;
	/** For a part that has states in place of a stroke, such as a Merge's two seats: the state. */
	state?: number;
}

const axes = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
export const liftDepth = 34;
/** How far a tray that rides off the edge of the deck falls, in art pixels: from the belt's height to the floor beside it. */
export const spillDrop = 12;
/** How far across a Merge each of its two seats is from the centre, in tiles. */
const mergeSeat = 0.25;

/** How far `now` is through the recorded span from `start` to `end`: 0 before it, 1 after, and 1 for a span of no length. */
function through(now: number, start: number, end: number) {
	return now >= end ? 1 : now <= start ? 0 : (now - start) / (end - start);
}

function ease(t: number) {
	return t * t * (3 - 2 * t);
}

function shift(pallet: GridMotion, direction: Direction, stride: Point, tiles: number) {
	const [dx, dy] = axes[direction];
	pallet.x += dx * stride.x * tiles;
	pallet.y += dy * stride.y * tiles;
}

/**
 * How far the belts' tread has run at simulated time `now` on a platform of CPU speed `speed`, as a share of its
 * print's repeat, which is half a tile. The tread moves one tile in the time a tray takes to cross one, so a tray
 * rides it without sliding. -1 for a still picture.
 */
export function beltPhase(now: number, speed: number, still: boolean) {
	if (still || !(speed > 0)) return -1;
	const repeats = now * speed / modules.turn.moveMs * 2;
	return repeats - Math.floor(repeats);
}

export function ethernetInlet(index: number, direction: Direction, width: number | undefined, size: number) {
	if (!width || neighbor(index, opposite[direction], width, size) < 0) return direction;
	const right = clockwise[direction], left = opposite[right];
	if (neighbor(index, opposite[right], width, size) < 0) return right;
	if (neighbor(index, opposite[left], width, size) < 0) return left;
	return neighbor(index, direction, width, size) < 0 ? opposite[direction] : direction;
}

export function outBelt(block: Block, side: Direction) {
	return block.kind === 'router' || block.kind === 'splitter' ? 'out' + ((side + 4 - block.direction) % 4) : 'belt' + side;
}

export function inBelt(block: Block, side: Direction) {
	return isFork(block) ? 'inlet' : 'belt' + opposite[side];
}

// A missed save may still carry the original load on to another Query.
function isReceipt(trace: Trace, call: Call) {
	return call.found !== false && (call.value === 'receipt' || (trace.initial !== undefined && call.value !== undefined));
}

/** A row the Pack files and keeps: every row of an answer but the last, which closes the page and carries it on. */
export function filedRow(step: Step) {
	const { pack } = step;
	return pack && pack.received < pack.total ? pack : undefined;
}

/**
 * Where a stopped tray goes after its last module: it rides on toward the next cell as if something were there. Over
 * an empty cell or the deck's rim it slides off and falls; onto a module that refuses it, it stalls just inside. The
 * spill lasts from the tray's last step to the trace's end, where the tray bursts.
 */
export function spillMotion(trace: Trace, now: number, stride: Point, grid: Grid, width: number): GridMotion | undefined {
	const last = trace.steps.at(-1);
	if (!trace.stop || !last || last.out === undefined || now < last.end || now > trace.end) return;
	const t = through(now, last.end, trace.end);
	const next = neighbor(last.index, last.out, width, grid.length);
	const owners = tileOwners(grid, width);
	const owner = next >= 0 ? owners?.[next] ?? next : -1;
	const refused = owner >= 0 && !!grid[owner];
	const pallet: GridMotion = { index: last.index, x: 0, y: 0, lift: 0, value: trace.initialCargo ?? trace.initial };
	// Ride half a cell onto the refusing module, or most of the way to the empty cell's centre, then stop or drop.
	const ride = refused ? 0.6 : 0.85;
	const slide = Math.min(1, t / (refused ? 0.55 : 0.6));
	shift(pallet, last.out, stride, 0.5 + (ride - 0.5) * (1 - (1 - slide) * (1 - slide)));
	if (!refused && t > 0.6) {
		const fall = (t - 0.6) / 0.4;
		pallet.lift = -spillDrop * fall * fall;
		pallet.spilling = 'fall';
	} else pallet.spilling = refused ? 'stall' : 'slide';
	return pallet;
}

/**
 * The tray of `trace` at `now`, or nothing while it is below the deck: waiting in an Ethernet's buffer, away at a
 * store, or gone. `meeting`, by cell, is how far a Merge has drawn its two trays together (`mergesMeeting`).
 */
export function trayAt(trace: Trace, now: number, stride: Point, grid: Grid, width: number, meeting?: ArrayLike<number>): GridMotion | undefined {
	const steps = trace.steps;
	if (!steps.length || now < trace.at) return;
	const last = steps[steps.length - 1];
	if (trace.stop && last.out !== undefined && now >= last.end) return spillMotion(trace, now, stride, grid, width);
	let i = steps.length - 1;
	while (i > 0 && !(steps[i].start <= now)) i--;
	const step = steps[i];
	// Not started: it waits below the deck. Left with nowhere recorded to go: its record ended there.
	if (!(step.start <= now) || now >= step.end) return;
	let value = trace.initialCargo ?? trace.initial, receipt = false;
	for (let j = 0; j < i; j++) {
		const { call, packed } = steps[j];
		if (call) {
			value = call.cargo ?? call.value;
			receipt = isReceipt(trace, call);
		} else if (packed !== undefined) {
			value = packed;
			receipt = false;
		}
	}
	const block = grid[step.index], kind = block?.kind;
	const pallet: GridMotion = { index: step.index, x: 0, y: 0, lift: 0, value, receipt };
	const call = step.call;
	if (kind === 'query') {
		// The answer is back: its tray rises on the return lift and rests there until the next module takes it.
		if (call && now >= call.liftAt) {
			pallet.index = step.port ?? step.index;
			pallet.value = call.cargo ?? call.value;
			pallet.receipt = isReceipt(trace, call);
			pallet.lift = -liftDepth * (1 - through(now, call.liftAt, call.resume));
			return pallet;
		}
		// Sunk into the Send, or a further row that has no way out but the lift: below the deck.
		if (step.returnOnly || now >= step.worked) return;
	}
	const seat = block && step.merge?.lane !== undefined ? (step.merge.lane ? mergeSeat : -mergeSeat) : 0;
	const previous = steps[i - 1];
	if (now < step.moved && previous?.out !== undefined) {
		// Travelling in: straight from the centre of the module before to this one's, at the belt's speed.
		const progress = through(now, step.start, step.moved);
		const origin = previous.port ?? previous.index;
		pallet.progress = progress;
		if (progress < 0.5) {
			pallet.index = origin;
			shift(pallet, previous.out, stride, progress);
		} else shift(pallet, previous.out, stride, progress - 1);
		if (seat && block) shift(pallet, clockwise[block.direction], stride, seat * progress);
		return pallet;
	}
	const work = through(now, step.moved, step.worked);
	if (kind === 'ethernet') pallet.lift = -liftDepth * (1 - work);
	else if (kind === 'query' || kind === 'reply' || kind === 'empty') pallet.lift = -liftDepth * work;
	else if (kind === 'pack' && filedRow(step)) {
		// The hatch opens, the row sinks into the die, and the hatch shuts over it.
		pallet.filing = Math.min(1, 4 * work, 4 * (1 - work));
		pallet.lift = -liftDepth * through(work, 0.25, 0.75);
	} else if (step.packed !== undefined && work >= 0.5) {
		pallet.value = step.packed;
		pallet.receipt = false;
	} else if (seat && block) {
		// Seated beside the centre. The second of a split request's trays draws both to the centre as the Merge joins them.
		const apart = step.merge?.received === 2 ? 1 - work : 1 - (meeting?.[step.index] ?? 0);
		shift(pallet, clockwise[block.direction], stride, seat * apart);
	}
	return pallet;
}

/** How long an Ethernet's shutter takes to open or close one notch for a tray that joins or leaves its buffer, in simulated ms. */
const shutterMs = 1;

/**
 * Adds to `waiting`, by cell, how far `trace`'s tray holds its Ethernet's shutters open at `now`: it opens a notch as
 * the tray joins the buffer below the deck, and closes it as the lift takes the tray up. A whole number when settled.
 */
export function ethernetBuffer(trace: Trace, now: number, grid: Grid, waiting: Float64Array) {
	const first = trace.steps[0];
	if (!first || grid[first.index]?.kind !== 'ethernet' || now < first.arrive) return;
	const opened = Math.min(1, (now - first.arrive) / shutterMs);
	const closed = first.start <= now ? Math.min(1, (now - first.start) / shutterMs) : 0;
	if (opened > closed) waiting[first.index] += opened - closed;
}

/** How far each Merge has drawn its two trays together at `now`, by cell: from the second tray's own recorded work there. */
export function mergesMeeting(traces: readonly Trace[], now: number, meeting: Float64Array) {
	meeting.fill(0);
	for (const trace of traces) {
		const last = trace.steps.at(-1);
		if (last?.merge?.received === 2 && now >= last.moved && now < last.worked) meeting[last.index] = through(now, last.moved, last.worked);
	}
}

/** Out over the first two fifths of a span, held, and back over the last two fifths. */
function press(drives: Drive[], index: number, part: string, t: number) {
	const stroke = t < 0.42 ? ease(t / 0.42) : t < 0.58 ? 1 : ease((1 - t) / 0.42);
	if (stroke > 0) drives.push({ index, part, stroke });
}

/** A lift that lowers its tray over `from` to `to`, then comes back up empty over the following `back` ms. */
function lowering(drives: Drive[], index: number, part: string, now: number, from: number, to: number, back: number) {
	if (now < from || now >= to + back) return;
	drives.push({ index, part, stroke: now < to ? through(now, from, to) : 1 - through(now, to, to + back) });
}

/**
 * The parts `trace`'s tray moves at `now`: each lift under it, a Router's gate, a bend's rollers, the Pack's press,
 * a Merge's seat. Every span is one the simulation recorded.
 *
 * A lift that raises trays (an Ethernet's, a Query's return) rests down, and goes back down while the tray it raised
 * rolls off it, which the platform waits for before it raises the next. Its stroke is how far it has risen. A lift
 * that lowers trays (a Query's Send, a Reply's) rests level, and comes back up in the time a tray takes to travel
 * onto it, so it is level when the next one arrives. Its stroke is how far it has sunk.
 */
export function trayDrives(trace: Trace, now: number, grid: Grid, drives: Drive[]) {
	const steps = trace.steps;
	for (let i = 0; i < steps.length; i++) {
		const step = steps[i];
		if (!(step.start <= now)) break;
		const block = grid[step.index];
		if (!block) continue;
		const { index, start, moved, worked, call } = step, next = steps[i + 1];
		// A lift that raised the tray holds it until it starts off, and from that moment goes back down empty.
		const onLift = next ? now < next.moved : now < step.end;
		const raised = next && now >= next.start ? 1 - through(now, next.start, next.moved) : 1;
		if (block.kind === 'ethernet') {
			if (onLift) drives.push({ index, part: 'tool', stroke: now < worked ? through(now, moved, worked) : raised });
		} else if (block.kind === 'query') {
			if (!step.returnOnly) lowering(drives, index, 'send', now, moved, worked, moved - start);
			if (call && now >= call.liftAt && onLift)
				drives.push({ index: step.port ?? index, part: 'return', stroke: now < call.resume ? through(now, call.liftAt, call.resume) : raised });
		} else if (block.kind === 'reply' || block.kind === 'empty') {
			lowering(drives, index, 'tool', now, moved, worked, moved - start);
		} else if (block.kind === 'router') {
			// The gate of the outlet the Router chose swings across while it reads the request on its first segment, or while
			// the tray rolls onto a later one. It stays until the tray leaves, and swings back as the tray rolls on.
			const lane = step.out === undefined || step.out === opposite[block.direction] ? undefined : (step.out + 4 - block.direction) % 4;
			if (lane === undefined) continue;
			const across = block.segment ? through(now, start, moved) : through(now, moved, worked);
			const stroke = ease(now < step.end ? across : next ? 1 - through(now, next.start, next.moved) : 0);
			if (stroke > 0) drives.push({ index, part: 'sort' + lane, stroke });
		} else if (block.kind === 'turn') {
			// A bend's rollers swing to take the tray as it rolls on, and are back in line to send it on when it arrives.
			if (now < moved) press(drives, index, 'tool', through(now, start, moved));
		} else if (block.kind === 'pack') {
			if (!filedRow(step) && now >= moved && now < worked) press(drives, index, 'tool', through(now, moved, worked));
		} else if (block.kind === 'merge' && step.merge?.lane !== undefined && now >= moved && now < step.end) {
			drives.push({ index, part: 'tool', stroke: 1, state: step.merge.received === 2 ? 3 : 1 << step.merge.lane });
		}
	}
}
