import type { InstalledHop } from '../service/connections';
import { cacheFor, datasetFor } from '../service/records';
import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import { saving, type Outcome, type Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Admission, ReplyContext, Station } from '../engine/station';

import { serveInTurn } from './processor';
import { abandonWalk, afterCall, outletPick, callReach, callStatement, mergeWalk, movedUnderTray, paceWalk, parkAtMerge, splitWalk, staleWalk, walkAt, walkFailure, walkWork, type ModuleWalk } from './modules';
import { routeStore, stores, targets } from './routing';

/**
 * An application server. Its Queries ask the stores they are cabled to: a cache or a database, in turn when there are
 * both. Whatever a cache is filled with, the platform's own modules do: nothing happens behind the player's back.
 *
 * A server platform runs its modules: a request walks from the Ethernet module across the belts to a Query, which is where the
 * server asks for data as above, and on from the Query to the Reply once the answer is back. Its processor does each
 * module's work. A platform without a working path turns requests away with the reason (`modules.ts`).
 */
export interface ApplicationOperation {
	work(trace: Trace, app: Machine, kernel: Kernel): number;
	route(kernel: Kernel, trace: Trace, app: Machine, at: number): void;
}
export type Application = Partial<Record<NonNullable<Trace['op']>, ApplicationOperation>>;
/** A machine a Query asks for rows besides a cache: a database, or a pooler or data router in front of one. */
const isDatabase = (n: Machine) => n.kind === 'primary' || n.kind === 'pooler' || n.kind === 'datarouter';

export class AppStation implements Station {
	constructor(private readonly operations: Application = {}) {}
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, k: Kernel, capacity: Capacity): Admission {
		const operation = this.operations[trace.op ?? 'page']?.work(trace, node, k) ?? 1;
		if (!node.program) return serveInTurn(trace, node, at, capacity, operation);
		if (trace.walk && staleWalk(trace.walk, node)) {
			abandonWalk(trace.walk, at);
			return { failure: movedUnderTray, wait: 0, outcome: 'refused' };
		}
		const fresh = trace.walk?.node !== node.id;
		const walk = walkAt(trace, node, at, outletPick(k, node, trace));
		if (fresh) k.traffic?.walk(node.id, walk.view);
		const failure = walkFailure(walk.end, trace);
		const slot = serveInTurn(trace, node, at, capacity, operation * walkWork(node, walk));
		if ('failure' in slot) {
			walk.view.end = at;
			return slot;
		}
		for (const tray of paceWalk(walk, node, at, slot.start, slot.end, k.trayId)) k.traffic?.walk(node.id, tray);
		// The tray crosses the modules it can reach, then stops where the path breaks.
		return failure ? { failure, wait: Math.round(slot.start - at), outcome: 'refused' } : slot;
	}

	serve(t: Trace, app: Machine, at: number, hop: Hop, k: Kernel) {
		const walk = app.program ? t.walk : undefined;
		if (walk && staleWalk(walk, app)) {
			abandonWalk(walk, at);
			return k.path.fail(t, at, movedUnderTray);
		}
		if (walk && walk.node === app.id && 'reply' in walk.end) {
			walk.view.end = at;
			// An Empty reply answers without the record the customer asked for. One tray of a split request just ends there.
			if (walk.end.empty && t.root !== undefined) return k.path.fail(t, at, 'This tray ended without an answer.');
			if (walk.end.empty) return k.path.reject(t, at, 'The platform answered without the record.');
			if (!k.claim(t, at)) return;
			const want = t.kind === 'edit' ? 1 : t.rows ?? 1, got = t.got ?? 1;
			if (got < want) return k.path.reject(t, at, 'The page lists ' + got + ' of ' + want + ' rows. Set the Query to fetch the whole page.');
			const stores = t.kind === 'edit' ? 1 : t.sources ?? 1, answered = t.from?.length ?? 0;
			if (stores > 1 && answered < stores)
				return k.path.reject(t, at, 'The page needs records from ' + stores + ' stores and carries ' + answered + '.');
			return k.path.reply(t, at);
		}
		if (walk && walk.node === app.id && 'split' in walk.end) return this.split(t, app, walk, at, k);
		if (walk && walk.node === app.id && 'merge' in walk.end) return this.merge(t, app, walk, at, k);
		this.call(t, app, at, hop, k);
	}

	/** A Splitter sends a second tray of the same request another way. Both go on across the platform at once. */
	private split(t: Trace, app: Machine, walk: ModuleWalk, at: number, k: Kernel) {
		const twin = k.split(t);
		twin.walk = splitWalk(walk, app, at, k.trayId, outletPick(k, app, t));
		for (const tray of [t, twin]) {
			if (tray.walk) k.traffic?.walk(app.id, tray.walk.view);
			this.carryOn(tray, app, at, k, 'Leave the Splitter');
		}
	}

	/** A Merge lets a lone tray through. Of a split request's two, the first waits for the second, and they leave as one. */
	private merge(t: Trace, app: Machine, walk: ModuleWalk, at: number, k: Kernel) {
		if (!('merge' in walk.end)) return;
		const met = k.gather(t, at, app.id + '/' + walk.end.merge);
		if (met === 'wait') return parkAtMerge(walk);
		if (met === 'spent' || met === 'dead') {
			abandonWalk(walk, at);
			return met === 'dead' ? k.path.reject(t, at, 'The Merge waited for a tray that never came.') : undefined;
		}
		const waiting = met === 'alone' ? undefined : met;
		const joined = mergeWalk(walk, app, at, outletPick(k, app, t), waiting?.walk, waiting && k.trayId());
		if (joined) k.traffic?.walk(app.id, joined);
		if (waiting) {
			// The one tray carries what both found.
			for (const store of waiting.from ?? []) if (!t.from?.includes(store)) (t.from ??= []).push(store);
			t.got = Math.max(t.got ?? 0, waiting.got ?? 0) || undefined;
		}
		this.carryOn(t, app, at, k, 'Leave the Merge');
	}

	/** The platform takes the request in again for its next stretch of modules. */
	private carryOn(t: Trace, app: Machine, at: number, k: Kernel, reason: string) {
		k.schedule(at, { kind: 'arrival', trace: t, hop: { node: app.id, reason } });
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
		return this.resume(t, app, at, k, !reply.miss, t.list && store === 'primary' ? t.got : 1);
	}

	/**
	 * The answer to a platform's Query is back: the tray goes on from the Query's ok lift, or from its failed lift when the
	 * store missed the key or the request failed there, carrying why as its `result`. The platform takes the request in
	 * again for the next stretch of modules, which ends at the Reply or at another Query. A failure with no belt on the
	 * failed lift ends the request there. `crossed` is false for a query turned away before it left. Returns false when
	 * the request is not walking this platform, so the reply goes on back.
	 */
	private resume(t: Trace, app: Machine, at: number, k: Kernel, found: boolean, rows = 1, crossed = true) {
		const walk = app.program ? t.walk : undefined;
		if (!walk || walk.node !== app.id || !('call' in walk.end)) return false;
		if (staleWalk(walk, app)) {
			abandonWalk(walk, at);
			k.path.fail(t, at, movedUnderTray);
			return true;
		}
		const failed = t.failure !== undefined;
		t.outcome = failed ? t.outcome ?? 'refused' : found ? 'ok' : 'miss';
		afterCall(walk, app, found && !failed, at, outletPick(k, app, t), rows);
		if (failed) {
			if (!walk.cells.length) {
				// Nothing takes the tray off the failed lift: it waits in the Query and the request ends there.
				walk.view.stop = 'no-value';
				walk.view.end = at;
				return false;
			}
			t.setback ??= t.failure;
			t.failure = undefined;
		}
		// The Query's cable is behind the request now; it re-enters the platform over the cable it came in on.
		if (crossed) t.path!.pop();
		this.carryOn(t, app, at, k, 'Carry the answer on from the Query');
		return true;
	}
}
