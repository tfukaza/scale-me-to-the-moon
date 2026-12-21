import { claim, forget, join, lineAt, load, release, withdraw, type DeckState, type Waiting } from '../resources/deck';
import type { Machine } from '../service/topology';
import type { Outcome, Trace } from '../service/workload';
import type { Kernel } from '../engine/kernel';
import { abandonWalk, awaitEthernet, closeView, deckRemoved, enterModule, movedUnderTray, programOf, riseOnLift, type ModuleWalk } from './modules';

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

/** The deck of the stack the tray crosses, bottom first. Its record says so, and every tray made of it stays there. */
export const storeyOf = (tray: DeckTray) => walkOf(tray).view.storey ?? 0;

/**
 * A platform's decks, saved in the machine's memory: who stands on which module of each, and every tray on them or
 * waiting for them. A platform stacks `program.storeys` decks of the same modules, and each runs its own trays.
 */
export interface PlatformDeck {
	/** One deck's modules and lines each, bottom first. */
	storeys: DeckState[];
	/** How many trays each deck holds or has in line. */
	held: number[];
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
 *
 * A platform of several decks runs that factory once per deck. A request goes to the deck with the fewest trays, in
 * turn among equals, and its trays stay on that deck.
 */
export class Trays {
	private readonly ready: DeckTray[] = [];

	constructor(private readonly reached: (tray: DeckTray, node: Machine, at: number, k: Kernel) => void) {}

	/**
	 * The platform's decks. A layout changed since its trays started drops them first: their cell numbers name other
	 * modules now. Decks added to the stack start empty, and a deck taken away drops the trays on it.
	 */
	private deck(node: Machine, at: number, k: Kernel): PlatformDeck {
		const state = k.memory(node.id), { revision = 0, storeys = 1 } = programOf(node);
		if (state.deck && state.deck.revision !== revision) this.scrap(node, at, k, movedUnderTray, 'refused');
		const deck = state.deck ??= { storeys: [], held: [], trays: {}, revision };
		while (deck.storeys.length < storeys) {
			deck.storeys.push({ cells: {} });
			deck.held.push(0);
		}
		if (deck.storeys.length > storeys) this.strip(deck, storeys, at, k);
		return deck;
	}

	/** The platform was edited: trays on a layout that changed, or on a deck taken away, are dropped now. */
	settle(node: Machine, at: number, k: Kernel) {
		if (k.memory(node.id).deck) this.deck(node, at, k);
	}

	/** The stack is down to `storeys` decks: the trays on the ones taken away stop there and their requests fail. */
	private strip(deck: PlatformDeck, storeys: number, at: number, k: Kernel) {
		const dropped: DeckTray[] = [];
		for (const key in deck.trays) if (storeyOf(deck.trays[key]) >= storeys) dropped.push(deck.trays[key]);
		deck.storeys.length = deck.held.length = storeys;
		for (const tray of dropped) delete deck.trays[tray.id];
		for (const tray of dropped) {
			abandonWalk(walkOf(tray), at);
			if (tray.trace) k.path.fail(tray.trace, at, deckRemoved, 'refused');
		}
	}

	/** The deck a new request goes to: the one with the fewest trays, and among equals the next in turn. */
	private assign(deck: PlatformDeck, node: Machine, k: Kernel) {
		const held = deck.held;
		if (held.length < 2) return 0;
		let least = held[0], equals = 1;
		for (let i = 1; i < held.length; i++) {
			if (held[i] < least) { least = held[i]; equals = 1; }
			else if (held[i] === least) equals++;
		}
		let turn = k.cursor(node.id + '>storeys') % equals;
		for (let i = 0; i < held.length; i++) if (held[i] === least && turn-- === 0) return i;
		return 0;
	}

	/**
	 * A request's tray reaches the platform over a cable at `at` and asks for the first module of its walk, the
	 * Ethernet. One that is not started by `patience` is turned away.
	 */
	start(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const deck = this.deck(node, at, k);
		const storey = this.assign(deck, node, k);
		if (storey) walkOf(tray).view.storey = storey;
		deck.trays[tray.id] = tray;
		deck.held[storey]++;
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
		const deck = this.deck(node, at, k), storey = storeyOf(tray);
		deck.trays[tray.id] = tray;
		deck.held[storey]++;
		tray.lift = lift;
		if (claim(deck.storeys[storey], lift, tray.id, tray.group, at)) this.rise(tray, node, at, k);
	}

	/** A second tray comes to stand on the module `tray` holds: the one a Splitter makes of it. */
	twin(tray: DeckTray, other: DeckTray, node: Machine, k: Kernel) {
		const deck = k.memory(node.id).deck;
		if (!deck || tray.cell === undefined) return;
		const storey = storeyOf(tray);
		deck.trays[other.id] = other;
		deck.held[storey]++;
		other.cell = tray.cell;
		join(deck.storeys[storey], tray.cell, other.id);
	}

	/** The tray is done on its module: it asks for the next one, or has come to the end of its stretch. */
	ask(tray: DeckTray, node: Machine, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck, walk = walkOf(tray);
		if (!deck) return;
		if (walk.pos + 1 >= walk.cells.length) return this.reached(tray, node, at, k);
		if (claim(deck.storeys[storeyOf(tray)], walk.cells[walk.pos + 1], tray.id, tray.group, at)) this.enter(tray, node, at, at, k);
	}

	/** The next module has taken the tray: it leaves the one it stands on, which the next in line for that one takes. */
	private enter(tray: DeckTray, node: Machine, asked: number, at: number, k: Kernel) {
		const from = tray.cell, walk = walkOf(tray), { grid } = programOf(node);
		const next = walk.cells[walk.pos + 1];
		const { moved, worked } = enterModule(walk, node, asked, at, k.memory(node.id).deck?.storeys[storeyOf(tray)]?.cells[next]?.kept === tray.group);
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
		const floor = k.memory(node.id).deck?.storeys[storeyOf(tray)];
		if (floor) this.admitted(floor, cell, release(floor, cell, tray.id, at, keep), node, at, k);
	}

	/** Module `cell` of deck `floor` has taken `next`, the first tray in line for it. */
	private admitted(floor: DeckState, cell: number, next: Waiting | undefined, node: Machine, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck;
		while (deck && next) {
			const tray = deck.trays[next.tray];
			if (tray) return tray.lift === undefined ? this.enter(tray, node, next.at, at, k) : this.rise(tray, node, at, k);
			// The tray in line is gone: the module goes to the one behind it.
			next = release(floor, cell, next.tray, at);
		}
	}

	/**
	 * The tray leaves the platform: sunk into a Query or a Reply, filed in a Pack, seated in a Merge or stopped. With
	 * `keep`, the module it stood on stays kept for the other trays of its request.
	 */
	leave(tray: DeckTray, node: Machine, at: number, k: Kernel, keep?: number) {
		const deck = k.memory(node.id).deck;
		if (!deck || deck.trays[tray.id] !== tray) return;
		const storey = storeyOf(tray), floor = deck.storeys[storey];
		delete deck.trays[tray.id];
		deck.held[storey]--;
		if (floor && (tray.cell === undefined || tray.until === undefined)) withdraw(floor, tray.id);
		const cell = tray.cell, clearing = tray.clearing;
		tray.cell = tray.until = tray.lift = tray.clearing = tray.clearAt = undefined;
		if (clearing !== undefined) this.vacate(clearing, tray, node, at, k);
		if (cell !== undefined) this.vacate(cell, tray, node, at, k, keep);
	}

	/** No more trays of request `group` are coming: a Pack or Merge kept for it takes the next tray in line. */
	forget(node: Machine, group: number, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck;
		if (deck) for (const floor of deck.storeys) for (const { index, next } of forget(floor, group, at)) this.admitted(floor, index, next, node, at, k);
	}

	/** The platform's clock: every tray whose module is done with it at `at` moves on, and a tray that waited too long at an Ethernet is turned away. */
	due(node: Machine, at: number, k: Kernel) {
		if (!k.online(node.id, at)) return this.scrap(node, at, k, node.label + ' was offline during signal loss.', 'down');
		const deck = this.deck(node, at, k), ready = this.ready;
		ready.length = 0;
		for (const floor of deck.storeys) for (const key in floor.cells) for (const id of floor.cells[key].trays) {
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
		for (const floor of deck.storeys) for (const key in floor.cells) for (const waiting of floor.cells[key].line) {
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

	/**
	 * How busy the platform is: the share of the time a deck's busiest module stood occupied lately, averaged over its
	 * decks. `waiting` counts the requests in its Ethernets' buffers.
	 */
	load(node: Machine, at: number, k: Kernel) {
		const deck = k.memory(node.id).deck, { grid, storeys = 1 } = programOf(node);
		let waiting = 0, busy = 0;
		for (let storey = 0; storey < storeys; storey++) {
			const floor = deck?.storeys[storey];
			busy += load(floor, at);
			for (let i = 0; i < grid.length; i++) if (grid[i]?.kind === 'ethernet') waiting += lineAt(floor, i);
		}
		return { busy: busy / storeys, waiting };
	}
}
