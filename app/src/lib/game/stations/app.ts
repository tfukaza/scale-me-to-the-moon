import type { InstalledHop } from '../service/connections';
import { cacheFor, datasetFor } from '../service/records';
import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import { saving, type Outcome, type Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Admission, ReplyContext, Station } from '../engine/station';

import { serveInTurn } from './processor';
import { abandonWalk, afterCall, answerTrays, deckRemoved, outletPick, callReach, callStatement, mergeWalk, movedUnderTray, splitWalk, staleWalk, strandedWalk, stopWalk, walkAt, walkFailure, type ModuleWalk } from './modules';
import { routeStore, stores, targets } from './routing';
import { Trays, walkOf, type DeckTray } from './trays';

/**
 * An application server. Its Queries ask the stores they are cabled to: a cache or a database, in turn when there are
 * both. Whatever a cache is filled with, the platform's own modules do: nothing happens behind the player's back.
 *
 * A server platform runs its modules like a factory: a request's tray comes up at the Ethernet module and crosses the
 * belts one module at a time (`trays.ts`), each module holding one tray, to a Query. There the server asks for data as
 * above, and the tray goes on from the Query's return lift to the Reply once the answer is back. A platform without a
 * working path turns requests away with the reason (`modules.ts`).
 */
export interface ApplicationOperation {
	work(trace: Trace, app: Machine, kernel: Kernel): number;
	route(kernel: Kernel, trace: Trace, app: Machine, at: number): void;
}
export type Application = Partial<Record<NonNullable<Trace['op']>, ApplicationOperation>>;
/** A machine a Query asks for rows besides a cache: a database, or a pooler or data router in front of one. */
const isDatabase = (n: Machine) => n.kind === 'primary' || n.kind === 'pooler' || n.kind === 'datarouter';
/** The request whose trays may meet again on a platform: the one a Splitter forked, or the request itself. */
const groupOf = (t: Trace) => t.root ?? t.id;

/** A replacement tray has its own id, but still reaches the cable through the original Ethernet. */
function recordTray(k: Kernel, walk: ModuleWalk, packet?: number) {
	if (packet !== undefined && packet !== walk.view.id) {
		walk.view.packet = packet;
		walk.view.intake = walk.visited[0];
	}
	k.traffic?.walk(walk.node, walk.view);
}

export class AppStation implements Station {
	private readonly trays = new Trays((tray, node, at, k) => this.reached(tray, node, at, k));

	constructor(private readonly operations: Application = {}) {}

	admit(trace: Trace, node: Machine, at: number, hop: Hop, k: Kernel, capacity: Capacity): Admission {
		const operation = this.operations[trace.op ?? 'page']?.work(trace, node, k) ?? 1;
		if (!node.program) return serveInTurn(trace, node, at, capacity, operation);
		if (capacity.faults.down(node.id, at)) return { failure: node.label + ' is down.', wait: 0, outcome: 'down' };
		const walk = walkAt(trace, node, at, outletPick(k, node, trace));
		if (operation !== 1) walk.work = operation;
		recordTray(k, walk, trace.id);
		k.traffic?.enqueue(trace, node.id, at);
		this.trays.start({ id: trace.id, group: groupOf(trace), trace, patience: capacity.patience(trace, at),
			arriving: { at, reason: hop.reason } }, node, at, k);
		return { held: true };
	}

	/** A server without modules asks for the request's data once its processor has done the request's work. */
	serve(t: Trace, app: Machine, at: number, hop: Hop, k: Kernel) {
		this.call(t, app, at, hop, k);
	}

	due(node: Machine, at: number, k: Kernel) {
		if (node.program) this.trays.due(node, at, k);
	}

	powerLost(node: Machine, at: number, k: Kernel) {
		this.trays.scrap(node, at, k, node.label + ' was offline during signal loss.', 'down');
	}

	edited(node: Machine, at: number, k: Kernel) {
		if (node.program) this.trays.settle(node, at, k);
	}

	/** A tray seated in a Merge was waiting for one that will not come: the Merge takes other trays again. */
	abandoned(t: Trace, node: Machine, at: number, k: Kernel) {
		if (t.walk) abandonWalk(t.walk, at);
		this.trays.forget(node, groupOf(t), at, k);
	}

	load(node: Machine, at: number, k: Kernel) {
		return node.program ? this.trays.load(node, at, k) : undefined;
	}

	/**
	 * A tray's work on the last module of its stretch is done: it sinks into a Query or the Reply, is filed in a Pack,
	 * leaves a Splitter as two, meets its other tray at a Merge, or stops where the path breaks.
	 */
	private reached(tray: DeckTray, app: Machine, at: number, k: Kernel) {
		const t = tray.trace, walk = walkOf(tray), end = walk.end;
		if ('filed' in end) {
			const step = walk.view.steps.at(-1);
			if (step) step.end = at;
			walk.view.end = at;
			return this.trays.leave(tray, app, at, k, tray.group);
		}
		if ('stop' in end) {
			// The tray crossed the modules it could reach, and stops where the path breaks.
			stopWalk(walk, at);
			this.trays.leave(tray, app, at, k);
			if (!t) return;
			k.traffic?.dequeue(t.id, at);
			k.traffic?.stay(t, app.id, at, at, at, { rejected: true });
			t.steps.push({ name: app.label, node: app.id, kind: app.kind, wait: 0, rejected: true });
			return k.path.reject(t, at, walkFailure(end, t) ?? movedUnderTray);
		}
		if (!t) return this.trays.leave(tray, app, at, k);
		if ('split' in end) return this.split(tray, t, app, at, k);
		if ('merge' in end) return this.merge(tray, t, app, end.merge, at, k);
		// The tray has sunk into the Reply, or into the Query's Send: the module is free for the next.
		if ('reply' in end) {
			const step = walk.view.steps.at(-1);
			if (step) step.end = at;
			walk.view.end = at;
		}
		this.trays.leave(tray, app, at, k);
		k.traffic?.dequeue(t.id, at);
		if ('call' in end) return this.call(t, app, at, { node: app.id, reason: 'Ask from the Query' }, k);
		// An Empty reply answers without the record the customer asked for. One tray of a split request just ends there.
		if (end.empty && t.root !== undefined) return k.path.fail(t, at, 'This tray ended without an answer.');
		if (end.empty) return k.path.reject(t, at, 'The platform answered without the record.');
		if (!k.claim(t, at)) return;
		const want = t.kind === 'edit' ? 1 : t.rows ?? 1, got = t.got ?? 1;
		if (got < want) return k.path.reject(t, at, 'The page lists ' + got + ' of ' + want + ' rows. Set the Query to fetch the whole page.');
		const stores = t.kind === 'edit' ? 1 : t.sources ?? 1, answered = t.from?.length ?? 0;
		if (stores > 1 && answered < stores)
			return k.path.reject(t, at, 'The page needs records from ' + stores + ' stores and carries ' + answered + '.');
		k.path.reply(t, at);
	}

	/** A Splitter sends a second tray of the same request another way. Both leave it at once, each when its next module is free. */
	private split(tray: DeckTray, t: Trace, app: Machine, at: number, k: Kernel) {
		const twin = k.split(t);
		twin.walk = splitWalk(walkOf(tray), app, at, k.trayId, outletPick(k, app, t));
		if (!twin.walk) return;
		const other: DeckTray = { id: twin.id, group: tray.group, trace: twin };
		this.trays.twin(tray, other, app, k);
		k.traffic?.enqueue(twin, app.id, at);
		k.traffic?.serve(twin.id, at);
		for (const leaving of [tray, other]) {
			recordTray(k, walkOf(leaving), leaving.id);
			this.trays.ask(leaving, app, at, k);
		}
	}

	/** A Merge lets a lone tray through. Of a split request's two, the first waits in its seat for the second, and they leave as one. */
	private merge(tray: DeckTray, t: Trace, app: Machine, index: number, at: number, k: Kernel) {
		const walk = walkOf(tray);
		const met = k.gather(t, at, app.id + '/' + index);
		// The floor holds a seated tray. The Merge stays kept for the other tray of its request.
		if (met === 'wait') return this.trays.leave(tray, app, at, k, tray.group);
		if (met === 'spent' || met === 'dead') {
			abandonWalk(walk, at);
			this.trays.leave(tray, app, at, k);
			return met === 'dead' ? k.path.reject(t, at, 'The Merge waited for a tray that never came.') : undefined;
		}
		const waiting = met === 'alone' ? undefined : met;
		const joined = mergeWalk(walk, app, at, outletPick(k, app, t), waiting?.walk, waiting && k.trayId());
		if (joined) recordTray(k, walk, t.id);
		if (waiting) {
			// The one tray carries what both found.
			for (const store of waiting.from ?? []) if (!t.from?.includes(store)) (t.from ??= []).push(store);
			t.got = Math.max(t.got ?? 0, waiting.got ?? 0) || undefined;
		}
		this.trays.ask(tray, app, at, k);
	}

	/**
	 * The machines a request may use from `app`: the ones the Query it stands at is cabled to, or every machine the
	 * app has a cable to on a server without modules.
	 */
	private reach(t: Trace, app: Machine, k: Kernel) {
		const all = targets(k, app);
		const only = callReach(app.program ? t.walk : undefined, app);
		return only ? all.filter(n => only.includes(n.id)) : all;
	}

	/**
	 * Asks for the request's data: at a platform's Query, or straight away on a server without modules. A Query cabled to
	 * a cache and to databases asks them in turn, like any Query with several stores.
	 */
	private call(t: Trace, app: Machine, at: number, _hop: Hop, k: Kernel) {
		const operation = this.operations[t.op ?? 'page'];
		if (operation) return operation.route(k, t, app, at);
		if (t.op && t.op !== 'page') return k.path.reject(t, at, 'Unsupported application operation.');
		const reach = this.reach(t, app, k);
		const walk = app.program && t.walk?.node === app.id ? t.walk : undefined;
		// The Query's statement says what is asked of the store. A save needs a row on the tray: the customer's, or one a store answered with.
		t.statement = callStatement(walk, app);
		const verb = t.statement?.verb;
		// A query turned away before it leaves fails at its Query, as one turned away by its store does.
		const refuse = (reason: string, outcome: Outcome) => {
			t.failure = reason;
			t.outcome = outcome;
			if (!this.resume(t, app, at, k, false, 1, false)) k.path.reject(t, at, reason, outcome);
		};
		if ((verb === 'insert' || verb === 'apply') && t.body === undefined && t.result === undefined)
			return refuse('This Query saves a row, and the request carries none.', 'refused');
		const saves = saving(t);
		// A Query set to fetch the whole page asks the database for every row of it, not just one.
		t.list = !!walk && 'call' in walk.end && !!walk.end.list && !saves;
		if (t.kind === 'read' && !t.expectedDataset && (t.sources ?? 1) < 2)
			t.expectedDataset = datasetFor(app, stores(k, app), k.board, t.key);
		const cache = cacheFor(reach, t.key);
		const databases = cache ? reach.filter(isDatabase) : reach;
		if (cache && (!databases.length || k.cursor(app.id + '>stores') % 2 === 0))
			return k.path.hop(t, app, cache, at, { app: app.id, reason: (saves ? 'Write' : 'Look up') + ' key ' + t.key });
		routeStore(k, t, app, at, databases, this.asker(t, app, databases), refuse);
	}

	/**
	 * Who chooses the database for the Query the tray stands at. A server writes to one configured database; a Query
	 * cabled to another database instead asks that one.
	 */
	private asker(t: Trace, app: Machine, reach: readonly Machine[]): Machine {
		if (!app.writerId || !callReach(app.program ? t.walk : undefined, app) || reach.some(n => n.id === app.writerId)) return app;
		return reach.some(n => n.kind === 'primary') ? { ...app, writerId: undefined } : app;
	}

	returned(t: Trace, app: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: Kernel) {
		if (t.dataset && !t.failure && !reply.miss && !t.from?.includes(t.dataset)) (t.from ??= []).push(t.dataset);
		// A database answers a list with its rows, one to a tray. A cache hands back whatever it kept as one.
		const store = k.graph.machine(link.to)?.kind;
		return this.resume(t, app, at, k, !reply.miss, (t.list || t.results?.length) && store === 'primary' ? t.got : 1, !reply.local);
	}

	/**
	 * The answer to a platform's Query is back below the deck: its tray takes the Query's ok lift, or its failed lift when
	 * the store missed the key or the request failed there, carrying why as its `result`, and crosses the next stretch of
	 * modules, which ends at the Reply or at another Query. An answer of several rows rises one row to a tray, one after
	 * another. A failure with no belt on the failed lift ends the request there. `crossed` is false for a query turned
	 * away before it left. Returns false when the request is not walking this platform, so the reply goes on back.
	 */
	private resume(t: Trace, app: Machine, at: number, k: Kernel, found: boolean, rows = 1, crossed = true) {
		const walk = app.program ? t.walk : undefined;
		if (!walk || walk.node !== app.id || !('call' in walk.end)) return false;
		if (staleWalk(walk, app) || strandedWalk(walk, app)) {
			abandonWalk(walk, at);
			k.path.fail(t, at, staleWalk(walk, app) ? movedUnderTray : deckRemoved);
			return true;
		}
		const failed = t.failure !== undefined;
		t.outcome = failed ? t.outcome ?? 'refused' : found ? 'ok' : 'miss';
		const answer = afterCall(walk, app, found && !failed, outletPick(k, app, t), rows);
		if (!answer) return false;
		if (failed) {
			if (!walk.cells.length) {
				// Nothing takes the tray off the failed lift: it waits in the Query and the request ends there.
				abandonWalk(walk, at);
				return false;
			}
			t.setback ??= t.failure;
			t.failure = undefined;
		}
		// The Query's cable is behind the request now.
		if (crossed) t.path!.pop();
		k.traffic?.enqueue(t, app.id, at);
		const sunk = walk.view;
		const { port, walks } = answerTrays(walk, app, answer, at, k.trayId, t.results ?? (t.result ? [t.result] : undefined));
		for (const rising of walks) {
			const carries = rising === walk;
			// The tray that sank comes back up with the first row; each further row's tray is new on the floor's record.
			if (rising.view !== sunk) recordTray(k, rising, carries ? t.id : undefined);
			this.trays.back(carries
				? { id: t.id, group: groupOf(t), trace: t, arriving: { at, reason: 'Carry the answer on from the Query' } }
				: { id: k.trayId(), group: groupOf(t), row: rising }, app, port, at, k);
		}
		return true;
	}
}
