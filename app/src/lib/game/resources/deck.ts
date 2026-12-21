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
}

const fits = (cell: DeckCell, group: number) => !cell.trays.length && (cell.kept === undefined || cell.kept === group);
function tidy(deck: DeckState, index: number) {
	const cell = deck.cells[index];
	if (cell && !cell.trays.length && !cell.line.length && cell.kept === undefined) delete deck.cells[index];
}
/** Lets the first tray in line that the module can take onto it. */
function admit(deck: DeckState, index: number): Waiting | undefined {
	const cell = deck.cells[index];
	if (!cell || cell.trays.length) return;
	const first = cell.line.findIndex(w => cell.kept === undefined || cell.kept === w.group);
	if (first < 0) {
		tidy(deck, index);
		return;
	}
	const [next] = cell.line.splice(first, 1);
	cell.trays.push(next.tray);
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
 * Tray `tray` leaves module `index`. With `keep`, the empty module stays kept for that request's other trays. Returns
 * the tray in line that now holds the module, if one does.
 */
export function release(deck: DeckState, index: number, tray: number, keep?: number): Waiting | undefined {
	const cell = deck.cells[index];
	if (!cell) return;
	const at = cell.trays.indexOf(tray);
	if (at >= 0) cell.trays.splice(at, 1);
	if (cell.trays.length) return;
	cell.kept = keep;
	return admit(deck, index);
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
 * No more trays of request `group` are coming: every module kept for it opens. Returns the trays that now hold one,
 * each with its module.
 */
export function forget(deck: DeckState, group: number) {
	const admitted: { index: number; next: Waiting }[] = [];
	for (const key of Object.keys(deck.cells)) {
		const index = Number(key), cell = deck.cells[index];
		if (cell.kept !== group) continue;
		cell.kept = undefined;
		const next = admit(deck, index);
		if (next) admitted.push({ index, next });
		else tidy(deck, index);
	}
	return admitted;
}

/** How many trays wait in line for module `index`. */
export function lineAt(deck: DeckState | undefined, index: number) {
	return deck?.cells[index]?.line.length ?? 0;
}

/** How many modules hold a tray, and whether any tray waits for one. */
export function standing(deck: DeckState | undefined) {
	let held = 0, waiting = false;
	if (deck) for (const key in deck.cells) {
		const cell = deck.cells[key];
		if (cell.trays.length) held++;
		if (cell.line.length) waiting = true;
	}
	return { held, waiting };
}
