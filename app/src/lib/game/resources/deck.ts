/**
 * The modules of a server platform as a factory floor. A module holds one tray at a time: a tray that finds the next
 * module taken waits for it, in the order the trays asked, and stays on the module it is on meanwhile. So a slow module
 * backs the trays up behind it, one module each, as far as the Ethernet.
 *
 * This is only who stands where and who waits. How long a tray travels and works is the platform station's
 * (`stations/trays.ts`). Everything here is plain data, saved with the run.
 */
export interface DeckCell {
	/** The trays on the module: one, or the two a Splitter has just made of one. */
	trays: number[];
	/** The request the module is kept for while it stands empty: a Pack filing one answer's rows, or a Merge seating the first of a split request's two trays. */
	kept?: number;
	/** Trays waiting to come onto the module, first in line first. */
	line: Waiting[];
	/** Since when the module has held a tray without a break, while it holds one. */
	since?: number;
}
/** A tray in line for a module: the request it belongs to and when it asked. */
export interface Waiting {
	readonly tray: number;
	readonly group: number;
	readonly at: number;
}
export interface DeckState {
	/** By cell of the module grid. A Query's return lift is the cell of its tile. Only the cells in use are listed. */
	cells: Record<number, DeckCell>;
	/** How long each module has stood occupied lately, for the load reading. */
	duty?: Duty;
}
/**
 * Occupied time by cell, in ms, over two metering windows: the one that began at `from` and the one before it. Only
 * finished occupancies are added; a module still holding its tray counts from the cell's `since`.
 */
export interface Duty {
	from: number;
	busy: Record<number, number>;
	before: Record<number, number>;
}
/** The length of a metering window. The load reading covers the last whole window and the one running. */
export const dutyWindowMs = 100;
const windowOf = (at: number) => Math.floor(at / dutyWindowMs) * dutyWindowMs;

/** Module `index` stood occupied from `since` to `at`: the time goes to the windows it fell in. */
function tally(deck: DeckState, index: number, since: number, at: number) {
	const window = windowOf(at);
	let duty = deck.duty;
	if (!duty || window > duty.from + dutyWindowMs) duty = deck.duty = { from: window, busy: {}, before: {} };
	else if (window > duty.from) duty = deck.duty = { from: window, busy: {}, before: duty.busy };
	const now = at - Math.max(since, window), before = Math.min(at, window) - Math.max(since, window - dutyWindowMs);
	if (now > 0) duty.busy[index] = (duty.busy[index] ?? 0) + now;
	if (before > 0) duty.before[index] = (duty.before[index] ?? 0) + before;
}

/**
 * How busy the deck is at `at`: the share of the last whole window and the one running that its busiest module stood
 * occupied. A module is the deck's bottleneck when trays keep it full, so this is 1 while trays back up behind one.
 */
export function load(deck: DeckState | undefined, at: number) {
	if (!deck) return 0;
	const window = windowOf(at), from = window - dutyWindowMs, duty = deck.duty;
	// The record's windows are the reading's only while no window has passed since it was last written.
	const busy = duty && duty.from === window ? duty.busy : undefined;
	const before = duty && duty.from === window ? duty.before : duty && duty.from === from ? duty.busy : undefined;
	let most = 0;
	for (const key in deck.cells) {
		const since = deck.cells[key].since, index = Number(key);
		if (since !== undefined) most = Math.max(most, at - Math.max(since, from) + (busy?.[index] ?? 0) + (before?.[index] ?? 0));
	}
	// A module that stands empty now has only its finished occupancies.
	for (const key in busy) {
		const index = Number(key);
		if (deck.cells[index]?.since === undefined) most = Math.max(most, busy[index] + (before?.[index] ?? 0));
	}
	for (const key in before) {
		const index = Number(key);
		if (deck.cells[index]?.since === undefined && busy?.[index] === undefined) most = Math.max(most, before[index]);
	}
	return Math.min(1, most / (at - from));
}

const fits = (cell: DeckCell, group: number) => !cell.trays.length && (cell.kept === undefined || cell.kept === group);
function tidy(deck: DeckState, index: number) {
	const cell = deck.cells[index];
	if (cell && !cell.trays.length && !cell.line.length && cell.kept === undefined) delete deck.cells[index];
}
/** Lets the first tray in line that the module can take onto it, at `at`. */
function admit(deck: DeckState, index: number, at: number): Waiting | undefined {
	const cell = deck.cells[index];
	if (!cell || cell.trays.length) return;
	const first = cell.line.findIndex(w => cell.kept === undefined || cell.kept === w.group);
	if (first < 0) {
		tidy(deck, index);
		return;
	}
	const [next] = cell.line.splice(first, 1);
	cell.trays.push(next.tray);
	cell.since = at;
	return next;
}

/**
 * Tray `tray` of request `group` asks for module `index` at `at`. True when the module is free and now holds it;
 * otherwise the tray waits in line there.
 */
export function claim(deck: DeckState, index: number, tray: number, group: number, at: number) {
	const cell = deck.cells[index] ??= { trays: [], line: [] };
	if (fits(cell, group)) {
		cell.trays.push(tray);
		cell.since = at;
		return true;
	}
	cell.line.push({ tray, group, at });
	return false;
}

/** A second tray comes to stand on a module another holds: the one a Splitter makes. */
export function join(deck: DeckState, index: number, tray: number) {
	(deck.cells[index] ??= { trays: [], line: [] }).trays.push(tray);
}

/**
 * Tray `tray` leaves module `index` at `at`. With `keep`, the empty module stays kept for that request's other trays.
 * Returns the tray in line that now holds the module, if one does.
 */
export function release(deck: DeckState, index: number, tray: number, at: number, keep?: number): Waiting | undefined {
	const cell = deck.cells[index];
	if (!cell) return;
	const held = cell.trays.indexOf(tray);
	if (held >= 0) cell.trays.splice(held, 1);
	if (cell.trays.length) return;
	if (cell.since !== undefined) tally(deck, index, cell.since, at);
	cell.since = undefined;
	cell.kept = keep;
	return admit(deck, index, at);
}

/** Tray `tray` stops waiting for any module. */
export function withdraw(deck: DeckState, tray: number) {
	for (const key of Object.keys(deck.cells)) {
		const index = Number(key), cell = deck.cells[index];
		const at = cell.line.findIndex(w => w.tray === tray);
		if (at < 0) continue;
		cell.line.splice(at, 1);
		tidy(deck, index);
	}
}

/**
 * No more trays of request `group` are coming at `at`: every module kept for it opens. Returns the trays that now hold
 * one, each with its module.
 */
export function forget(deck: DeckState, group: number, at: number) {
	const admitted: { index: number; next: Waiting }[] = [];
	for (const key of Object.keys(deck.cells)) {
		const index = Number(key), cell = deck.cells[index];
		if (cell.kept !== group) continue;
		cell.kept = undefined;
		const next = admit(deck, index, at);
		if (next) admitted.push({ index, next });
		else tidy(deck, index);
	}
	return admitted;
}

/** How many trays wait in line for module `index`. */
export function lineAt(deck: DeckState | undefined, index: number) {
	return deck?.cells[index]?.line.length ?? 0;
}
