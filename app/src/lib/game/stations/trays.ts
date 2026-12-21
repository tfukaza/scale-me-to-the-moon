import { claim, forget, join, lineAt, release, standing, withdraw, type DeckState, type Waiting } from '../resources/deck';
import type { Machine } from '../service/topology';
import type { Outcome, Trace } from '../service/workload';
import type { Kernel } from '../engine/kernel';
import { abandonWalk, awaitEthernet, closeView, enterModule, movedUnderTray, programOf, riseOnLift, type ModuleWalk } from './modules';

/**
 * A tray on a server platform, or waiting for a module of it. The platform keeps it between events: what moves a tray
 * is the platform's own clock, one `due` event at the end of each module's work.
 */
export interface DeckTray {
	readonly id: number;
	/** The request whose trays may share a Pack or a Merge with this one. */
	readonly group: number;
	/** The request the tray carries, whose walk it is on. */
	trace?: Trace;
	/** For a row of an answer that is not its last: its own short walk to the Pack that files it. It carries no request. */
	row?: ModuleWalk;
	/** The module it stands on: a cell of the grid, or the tile of a Query's return lift. */
	cell?: number;
	/** When the module's work on it ends. Unset once it has, while the tray waits for the next module. */
	until?: number;
	/** The return lift it waits below, for an answer that is not up yet. */
	lift?: number;
	/** The lift it rose on, which it still holds while it rolls off: the lift is free once the tray is clear of it, at `clearAt`. */
	clearing?: number;
	clearAt?: number;
	/** The latest it may start on the platform, while it waits in an Ethernet's buffer. */
	patience?: number;
	/** What its request is here for, for the request's own record, until the platform starts on it. */
	arriving?: { readonly at: number; readonly reason: string };
}

/** The modules the tray is crossing. Kept in one place, the request or the row, so a saved run has one copy of it. */
export const walkOf = (tray: DeckTray) => (tray.trace?.walk ?? tray.row) as ModuleWalk;

/** A platform's deck, saved in the machine's memory: who stands on which module, and every tray on it or waiting for it. */
export interface PlatformDeck extends DeckState {
	trays: Record<number, DeckTray>;
	/** The revision of the layout the trays are crossing. */
	revision: number;
	/** The earliest patience among the trays waiting in an Ethernet's buffer. */
	patienceAt?: number;
}

/**
 * Moves trays across a server platform like parts across a factory: each module takes one tray, travels it in, works
 * on it and holds it until the next module is free (`resources/deck.ts`). `reached` is told when a tray's work on the
 * last module of its stretch is done. The times come from the catalog and the platform's CPU speed (`modules.ts`).
 */
export class Trays {
	private readonly ready: DeckTray[] = [];

	constructor(private readonly reached: (tray: DeckTray, node: Machine, at: number, k: Kernel) => void) {}

	/** The platform's deck. A layout changed since its trays started drops them first: their cell numbers name other modules now. */
	private deck(node: Machine, at: number, k: Kernel): PlatformDeck {
		const state = k.memory(node.id), revision = programOf(node).revision ?? 0;
		if (state.deck && state.deck.revision !== revision) this.scrap(node, at, k, movedUnderTray, 'refused');
		return state.deck ??= { cells: {}, trays: {}, revision };
	}

	/**
	 * A request's tray reaches the platform over a cable at `at` and asks for the first module of its walk, the
	 * Ethernet. One that is not started by `patience` is turned away.
	 */
	start(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const deck = this.deck(node, at, k);
		deck.trays[tray.id] = tray;
		this.ask(tray, node, at, k);
		if (deck.trays[tray.id] !== tray || tray.cell !== undefined || tray.patience === undefined) return;
		awaitEthernet(walkOf(tray), at);
		if (tray.patience <= at) return this.turnAway(tray, node, at, k);
		if (!Number.isFinite(tray.patience)) return;
		deck.patienceAt = Math.min(deck.patienceAt ?? tray.patience, tray.patience);
		k.schedule(tray.patience, { kind: 'due', node: node.id });
	}

	/** An answer is back below the platform at `at`: its tray asks for the return lift on tile `lift`. */
	back(tray: DeckTray, node: Machine, lift: number, at: number, k: Kernel) {
		const deck = this.deck(node, at, k);
		deck.trays[tray.id] = tray;
		tray.lift = lift;
		if (claim(deck, lift, tray.id, tray.group, at)) this.rise(tray, node, at, k);
	}

	/** A second tray comes to stand on the module `tray` holds: the one a Splitter makes of it. */
	twin(tray: DeckTray, other: DeckTray, node: Machine, k: Kernel) {
		const deck = k.memory(node.id).deck;
		if (!deck || tray.cell === undefined) return;
		deck.trays[other.id] = other;
		other.cell = tray.cell;
		join(deck, tray.cell, other.id);
	}

	/** The tray is done on its module: it asks for the next one, or has come to the end of its stretch. */
	ask(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck, walk = walkOf(tray);
		if (!deck) return;
		if (walk.pos + 1 >= walk.cells.length) return this.reached(tray, node, at, k);
		if (claim(deck, walk.cells[walk.pos + 1], tray.id, tray.group, at)) this.enter(tray, node, at, at, k);
	}

	/** The next module has taken the tray: it leaves the one it stands on, which the next in line for that one takes. */
	private enter(tray: DeckTray, node: Machine, asked: number, at: number, k: Kernel) {
		const from = tray.cell, walk = walkOf(tray), { grid } = programOf(node);
		const next = walk.cells[walk.pos + 1];
		const { moved, worked } = enterModule(walk, node, asked, at, k.memory(node.id).deck?.cells[next]?.kept === tray.group);
		tray.cell = next;
		tray.patience = undefined;
		this.begin(tray, node, at, k);
		this.work(tray, node, at, worked, k);
		if (from === undefined) return;
		// A lift that raised the tray cannot fetch the next one until this one has rolled clear of it.
		if (moved > at && (grid[from]?.kind === 'ethernet' || !grid[from])) {
			tray.clearing = from;
			tray.clearAt = moved;
			if (moved < worked) k.schedule(moved, { kind: 'due', node: node.id });
		} else this.vacate(from, tray, node, at, k);
	}

	/** The return lift has taken the tray: it rises onto the deck. */
	private rise(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const until = riseOnLift(walkOf(tray), node, at);
		tray.cell = tray.lift;
		tray.lift = undefined;
		this.begin(tray, node, at, k);
		this.work(tray, node, at, until, k);
	}

	/** The platform starts on a request that was waiting for it: the request's record says how long it waited. */
	private begin(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const t = tray.trace, arriving = tray.arriving;
		if (!t || !arriving) return;
		tray.arriving = undefined;
		k.traffic?.serve(t.id, at);
		t.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(at - arriving.at), operation: arriving.reason });
	}

	/** The module works on the tray until `until`, when the platform looks at it again. A power cut before then drops it. */
	private work(tray: DeckTray, node: Machine, at: number, until: number, k: Kernel) {
		tray.until = until;
		k.schedule(until, { kind: 'due', node: node.id });
		const lost = k.lostAt(node.id, at, until);
		if (lost !== undefined && lost > at && lost < until) k.schedule(lost, { kind: 'due', node: node.id });
	}

	/** The tray is off module `cell`: the first tray in line for it takes it. `keep` keeps the module for its request. */
	private vacate(cell: number, tray: DeckTray, node: Machine, at: number, k: Kernel, keep?: number) {
		const deck = k.memory(node.id).deck;
		if (deck) this.admitted(cell, release(deck, cell, tray.id, keep), node, at, k);
	}

	private admitted(cell: number, next: Waiting | undefined, node: Machine, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck;
		while (deck && next) {
			const tray = deck.trays[next.tray];
			if (tray) return tray.lift === undefined ? this.enter(tray, node, next.at, at, k) : this.rise(tray, node, at, k);
			// The tray in line is gone: the module goes to the one behind it.
			next = release(deck, cell, next.tray);
		}
	}

	/**
	 * The tray leaves the platform: sunk into a Query or a Reply, filed in a Pack, seated in a Merge or stopped. With
	 * `keep`, the module it stood on stays kept for the other trays of its request.
	 */
	leave(tray: DeckTray, node: Machine, at: number, k: Kernel, keep?: number) {
		const deck = k.memory(node.id).deck;
		if (!deck || deck.trays[tray.id] !== tray) return;
		delete deck.trays[tray.id];
		if (tray.cell === undefined || tray.until === undefined) withdraw(deck, tray.id);
		const cell = tray.cell, clearing = tray.clearing;
		tray.cell = tray.until = tray.lift = tray.clearing = tray.clearAt = undefined;
		if (clearing !== undefined) this.vacate(clearing, tray, node, at, k);
		if (cell !== undefined) this.vacate(cell, tray, node, at, k, keep);
	}

	/** No more trays of request `group` are coming: a Pack or Merge kept for it takes the next tray in line. */
	forget(node: Machine, group: number, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck;
		if (deck) for (const { index, next } of forget(deck, group)) this.admitted(index, next, node, at, k);
	}

	/** The platform's clock: every tray whose module is done with it at `at` moves on, and a tray that waited too long at an Ethernet is turned away. */
	due(node: Machine, at: number, k: Kernel) {
		if (!k.online(node.id, at)) return this.scrap(node, at, k, node.label + ' was offline during signal loss.', 'down');
		const deck = this.deck(node, at, k), ready = this.ready;
		ready.length = 0;
		for (const key in deck.cells) for (const id of deck.cells[key].trays) {
			const tray = deck.trays[id];
			if (tray && ((tray.until !== undefined && tray.until <= at) || (tray.clearAt !== undefined && tray.clearAt <= at))) ready.push(tray);
		}
		for (let i = 0; i < ready.length; i++) {
			const tray = ready[i];
			if (deck.trays[tray.id] !== tray) continue;
			if (tray.clearing !== undefined && tray.clearAt !== undefined && tray.clearAt <= at) {
				const lift = tray.clearing;
				tray.clearing = tray.clearAt = undefined;
				this.vacate(lift, tray, node, at, k);
			}
			if (tray.until === undefined || tray.until > at) continue;
			tray.until = undefined;
			this.ask(tray, node, at, k);
		}
		ready.length = 0;
		if (deck.patienceAt === undefined || at < deck.patienceAt) return;
		let soonest: number | undefined;
		for (const key in deck.cells) for (const waiting of deck.cells[key].line) {
			const tray = deck.trays[waiting.tray];
			if (tray?.patience === undefined) continue;
			if (tray.patience <= at) ready.push(tray);
			else soonest = Math.min(soonest ?? tray.patience, tray.patience);
		}
		deck.patienceAt = soonest;
		for (let i = 0; i < ready.length; i++) this.turnAway(ready[i], node, at, k);
		ready.length = 0;
	}

	/** The Ethernet's buffer held the request past its patience: the platform turns it away. */
	private turnAway(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const t = tray.trace, arrived = tray.arriving?.at ?? at;
		this.leave(tray, node, at, k);
		closeView(walkOf(tray).view, at);
		if (!t) return;
		k.traffic?.dequeue(t.id, at);
		k.traffic?.stay(t, node.id, at, at, at, { rejected: true });
		t.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(at - arrived), rejected: true });
		k.path.reject(t, at, node.label + ' queue is full.', 'busy');
	}

	/** The platform drops every tray it holds, for `reason`: it lost power, or its modules were changed under them. */
	scrap(node: Machine, at: number, k: Kernel, reason: string, outcome: Outcome) {
		const state = k.memory(node.id), deck = state.deck;
		if (!deck) return;
		state.deck = undefined;
		for (const key in deck.trays) {
			const tray = deck.trays[key];
			abandonWalk(walkOf(tray), at);
			if (tray.trace) k.path.fail(tray.trace, at, reason, outcome);
		}
	}

	/** How full the deck is: 1 while any tray waits for a module, otherwise the share of its modules holding one. `waiting` counts the requests in its Ethernets' buffers. */
	load(node: Machine, k: Kernel) {
		const deck = k.memory(node.id).deck, { grid } = programOf(node);
		let modules = 0, waiting = 0;
		for (let i = 0; i < grid.length; i++) {
			const block = grid[i];
			if (!block) continue;
			modules++;
			if (block.kind === 'ethernet') waiting += lineAt(deck, i);
		}
		const { held, waiting: blocked } = standing(deck);
		return { busy: blocked ? 1 : modules ? Math.min(1, held / modules) : 0, waiting };
	}
}
