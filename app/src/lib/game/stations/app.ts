import type { InstalledHop } from '../service/connections';
import { cacheFor, datasetFor } from '../service/records';
import type { Hop } from '../service/request-path';
import { cacheWrites, type Machine } from '../service/topology';
import { saving, type Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { ReplyContext, Station } from '../engine/station';

import { serveInTurn } from './processor';
import { abandonWalk, afterCall, outletPick, callReach, callStatement, mergeWalk, movedUnderTray, paceWalk, parkAtMerge, splitWalk, staleWalk, walkAt, walkFailure, walkWork, type ModuleWalk } from './modules';
import { routeStore, selfFetching, send, stores, targets } from './routing';

/**
 * An application server. It decides where each request's data comes from: the cache that owns the key, or a
 * database. It also does the caller's half of every cache policy: querying the database after a miss, filling
 * the cache with what came back, and updating or deleting a cached copy after an edit commits.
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
export class AppStation implements Station {
	constructor(private readonly operations: Application = {}) {}
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, k: Kernel, capacity: Capacity) {
		const operation = this.operations[trace.op ?? 'page']?.work(trace, node, k) ?? 1;
		if (!node.program) return serveInTurn(trace, node, at, capacity, operation);
		if (trace.walk && staleWalk(trace.walk, node)) {
			abandonWalk(trace.walk, at);
			return { failure: movedUnderTray, wait: 0 };
		}
		const fresh = trace.walk?.node !== node.id;
		const walk = walkAt(trace, node, at, outletPick(k, node, trace));
		if (fresh) k.traffic?.walk(node.id, walk.view);
		const failure = walkFailure(walk.end);
		const slot = serveInTurn(trace, node, at, capacity, operation * walkWork(node, walk));
		if ('failure' in slot) {
			walk.view.end = at;
			return slot;
		}
		for (const tray of paceWalk(walk, node, at, slot.start, slot.end, k.trayId)) k.traffic?.walk(node.id, tray);
		// The tray crosses the modules it can reach, then stops where the path breaks.
		return failure ? { failure, wait: Math.round(slot.start - at) } : slot;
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

	/** Asks for the request's data: at a platform's Query, or straight away on a server without modules. */
	private call(t: Trace, app: Machine, at: number, _hop: Hop, k: Kernel) {
		const operation = this.operations[t.op ?? 'page'];
		if (operation) return operation.route(k, t, app, at);
		if (t.op && t.op !== 'page') return k.path.reject(t, at, 'Unsupported application operation.');
		const reach = this.reach(t, app, k);
		const cache = cacheFor(reach, t.key);
		const walk = app.program && t.walk?.node === app.id ? t.walk : undefined;
		// The Query's statement says what is asked of the store. A save needs the row the request carries.
		t.statement = callStatement(walk, app);
		if (t.statement && saving(t) && t.kind !== 'edit')
			return k.path.reject(t, at, 'This Query saves a row, and the request carries none.');
		const saves = saving(t);
		// A Query set to fetch the whole page asks the database for every row of it, not just one.
		t.list = !!walk && 'call' in walk.end && !!walk.end.list && !saves;
		// A read that already carries its record hands it to the cache to keep: the fill of a cache-aside read.
		if (cache && !saves && walk?.loaded && t.dataset)
			return k.path.hop(t, app, cache, at, { app: app.id, set: true, reason: 'Set cached key ' + t.key });
		if (t.kind === 'read' && !t.expectedDataset && (t.sources ?? 1) < 2) {
			const cacheTargets = cache ? stores(k, cache) : undefined;
			const appDataset = datasetFor(app, stores(k, app), k.board, t.key);
			const cacheDataset = cache && selfFetching(k, cache) ? datasetFor(cache, cacheTargets ?? [], k.board, t.key) : undefined;
			t.expectedDataset = cacheDataset ?? appDataset;
		}
		if (cache && saves) {
			const writes = cacheWrites(cache);
			if (writes === 'behind' || (writes === 'through' && selfFetching(k, cache)))
				return k.path.hop(t, app, cache, at, { app: app.id,
					reason: (writes === 'behind' ? 'Write edit to cache · key ' : 'Write edit through cache · key ') + t.key });
		}
		if (cache && !saves && !(t.kind === 'author' && k.board.authorPrimary))
			k.path.hop(t, app, cache, at, { app: app.id, reason: 'Look up key ' + t.key });
		else routeStore(k, t, app, at, undefined, undefined, reach, this.asker(t, app, reach));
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
		if (reply.miss) {
			const reach = this.reach(t, app, k);
			// A Query cabled to the cache alone has nowhere else to ask: its tray leaves empty by the miss lift.
			if (callReach(app.program ? t.walk : undefined, app) && !stores(k, app, reach).some(n => n.kind === 'primary'))
				return this.resume(t, app, at, k, false);
			// Cache-aside: the cache had no copy, so the app queries its own store and fills the cache afterwards.
			t.path!.pop();
			routeStore(k, t, app, at, link.to, link, reach, this.asker(t, app, reach));
			return true;
		}
		if (t.kind === 'edit' && t.committed && !t.failure && this.afterCommit(t, app, at, link, k)) return true;
		const fill = reply.fill;
		if (fill && !t.failure && fill.aside?.from === link.from) {
			const deadline = k.deadline(t);
			send(k, fill.aside, at, cable => ({ kind: 'fill', cable, fill, deadline }), deadline);
		}
		if (t.dataset && !t.from?.includes(t.dataset)) (t.from ??= []).push(t.dataset);
		// A database answers a list with its rows, one to a tray. A cache hands back whatever it kept as one.
		const store = k.graph.machine(link.to)?.kind;
		return this.resume(t, app, at, k, true, t.list && store === 'primary' ? t.got : 1);
	}

	/**
	 * The answer to a platform's Query is back: the tray goes on from the Query's found or miss exit. The platform takes the request
	 * in again for the next stretch of modules, which ends at the Reply or at another Query. Returns false when the
	 * request is not walking this platform, so the reply goes on back.
	 */
	private resume(t: Trace, app: Machine, at: number, k: Kernel, found: boolean, rows = 1) {
		const walk = app.program ? t.walk : undefined;
		if (!walk || walk.node !== app.id || !('call' in walk.end)) return false;
		if (t.failure) {
			// Storage never answered: the tray waits in the Query and the request ends there.
			walk.view.stop = 'no-value';
			walk.view.end = at;
			return false;
		}
		if (staleWalk(walk, app)) {
			abandonWalk(walk, at);
			k.path.fail(t, at, movedUnderTray);
			return true;
		}
		afterCall(walk, app, found, at, outletPick(k, app, t), rows);
		// The Query's cable is behind the request now; it re-enters the platform over the cable it came in on.
		t.path!.pop();
		this.carryOn(t, app, at, k, 'Carry the answer on from the Query');
		return true;
	}

	/**
	 * Runs when a committed edit's reply comes back from the database. The app updates or deletes the key's
	 * cached copy as that cache's write policy says. Returns true when the reply waits for the cache.
	 */
	private afterCommit(t: Trace, app: Machine, at: number, link: InstalledHop, k: Kernel) {
		if (!t.dataset) return false;
		const cache = cacheFor(this.reach(t, app, k), t.key);
		if (!cache || cache.id === link.to) return false;
		const writes = cacheWrites(cache);
		if (writes === 'invalidate') {
			// Like a Redis DEL after the commit: the reply does not wait for it.
			const fill = { cache: cache.id, dataset: t.dataset, key: t.key, record: { version: t.version } };
			send(k, k.graph.hop(app.id, cache.id), at, cable => ({ kind: 'evict', cable, fill }));
			return false;
		}
		if (writes !== 'through' || selfFetching(k, cache)) return false;
		// Write-through from the app: SET the committed record, then acknowledge the edit.
		t.path!.length = t.path!.lastIndexOf(link);
		k.path.hop(t, app, cache, at, { app: app.id, reason: 'Update cached key ' + t.key });
		return true;
	}
}
