import type { InstalledHop } from '../../factory/connections';
import { cacheFor, datasetFor } from '../../factory/records';
import type { Hop } from '../../factory/request-path';
import { cacheWrites, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { ReplyContext, Station } from '../engine/station';

import { serveInTurn } from './processor';
import { afterCall, callReach, paceWalk, walkAt, walkFailure, walkWork } from './modules';
import { routeStore, selfFetching, send, stores, targets } from './routing';

/**
 * An application server. It decides where each request's data comes from: the cache that owns the key, or a
 * database. It also does the caller's half of every cache policy: querying the database after a miss, filling
 * the cache with what came back, and updating or deleting a cached copy after an edit commits.
 *
 * A server platform runs its modules: a request walks from the In across the belts to a Call, which is where the
 * server asks for data as above, and on from the Call to the Reply once the answer is back. Its processor does each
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
		const fresh = trace.walk?.node !== node.id;
		const walk = walkAt(trace, node, at);
		if (fresh) k.traffic?.walk(node.id, walk.view);
		const failure = walkFailure(walk.end);
		const slot = serveInTurn(trace, node, at, capacity, operation * walkWork(node, walk.cells));
		if ('failure' in slot) {
			walk.view.end = at;
			return slot;
		}
		paceWalk(walk, node, at, slot.start, slot.end);
		// The tray crosses the modules it can reach, then stops where the path breaks.
		return failure ? { failure, wait: Math.round(slot.start - at) } : slot;
	}

	serve(t: Trace, app: Machine, at: number, hop: Hop, k: Kernel) {
		const walk = app.program ? t.walk : undefined;
		if (walk && walk.node === app.id && 'reply' in walk.end) {
			walk.view.end = at;
			// An Empty reply answers without the record the customer asked for.
			return walk.end.empty ? k.path.reject(t, at, 'The platform answered without the record.') : k.path.reply(t, at);
		}
		this.call(t, app, at, hop, k);
	}

	/**
	 * The machines a request may use from `app`: the ones the Call it stands at is cabled to, or every machine the
	 * app has a cable to on a server without modules.
	 */
	private reach(t: Trace, app: Machine, k: Kernel) {
		const all = targets(k, app);
		const only = callReach(app.program ? t.walk : undefined, app);
		return only ? all.filter(n => only.includes(n.id)) : all;
	}

	/** Asks for the request's data: at a platform's Call, or straight away on a server without modules. */
	private call(t: Trace, app: Machine, at: number, _hop: Hop, k: Kernel) {
		const operation = this.operations[t.op ?? 'page'];
		if (operation) return operation.route(k, t, app, at);
		if (t.op && t.op !== 'page') return k.path.reject(t, at, 'Unsupported application operation.');
		const reach = this.reach(t, app, k);
		const cache = cacheFor(reach, t.key);
		// A read that already carries its record hands it to the cache to keep: the fill of a cache-aside read.
		if (cache && t.kind !== 'edit' && t.walk?.loaded && t.walk.node === app.id && t.dataset)
			return k.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, set: true, reason: 'Set cached key ' + t.key });
		if (t.kind === 'read' && !t.expectedDataset) {
			const cacheTargets = cache ? stores(k, cache) : undefined;
			const appDataset = datasetFor(app, stores(k, app), k.board);
			const cacheDataset = cache && selfFetching(k, cache) ? datasetFor(cache, cacheTargets ?? [], k.board) : undefined;
			t.expectedDataset = k.sharedPublication ? appDataset ?? cacheDataset : cacheDataset ?? appDataset;
		}
		if (cache && t.kind === 'edit') {
			const writes = cacheWrites(cache);
			if (writes === 'behind' || (writes === 'through' && selfFetching(k, cache)))
				return k.path.hop(t, app, cache, at, { role: 'lookup', app: app.id,
					reason: (writes === 'behind' ? 'Write edit to cache · key ' : 'Write edit through cache · key ') + t.key });
		}
		if (cache && t.kind !== 'edit' && !(t.kind === 'author' && k.board.authorPrimary))
			k.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, reason: 'Look up key ' + t.key });
		else routeStore(k, t, app, at, undefined, undefined, reach);
	}

	returned(t: Trace, app: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: Kernel) {
		if (reply.miss) {
			const reach = this.reach(t, app, k);
			// A Call cabled to the cache alone has nowhere else to ask: its tray leaves empty by the miss lift.
			if (callReach(app.program ? t.walk : undefined, app) && !stores(k, app, reach).some(n => n.kind === 'primary' || n.kind === 'replica'))
				return this.resume(t, app, at, k, false);
			// Cache-aside: the cache had no copy, so the app queries its own store and fills the cache afterwards.
			t.path!.pop();
			routeStore(k, t, app, at, link.to, link, reach);
			return true;
		}
		if (t.kind === 'edit' && t.committed && !t.failure && this.afterCommit(t, app, at, link, k)) return true;
		const fill = reply.fill;
		if (fill && !t.failure && fill.aside?.from === link.from) {
			const deadline = k.deadline(t);
			send(k, fill.aside, at, cable => ({ kind: 'fill', cable, fill, deadline }), deadline);
		}
		return this.resume(t, app, at, k, true);
	}

	/**
	 * The answer to a platform's Call is back: the tray goes on from the Call's found or miss exit. The platform takes the request
	 * in again for the next stretch of modules, which ends at the Reply or at another Call. Returns false when the
	 * request is not walking this platform, so the reply goes on back.
	 */
	private resume(t: Trace, app: Machine, at: number, k: Kernel, found: boolean) {
		const walk = app.program ? t.walk : undefined;
		if (!walk || walk.node !== app.id || !('call' in walk.end)) return false;
		if (t.failure) {
			// Storage never answered: the tray waits in the Call and the request ends there.
			walk.view.stop = 'no-value';
			walk.view.end = at;
			return false;
		}
		afterCall(walk, app, found, at);
		// The Call's cable is behind the request now; it re-enters the platform over the cable it came in on.
		t.path!.pop();
		k.schedule(at, { kind: 'arrival', trace: t, hop: { node: app.id, role: 'web', reason: 'Carry the answer on from the Call' } });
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
		k.path.hop(t, app, cache, at, { role: 'lookup', app: app.id, reason: 'Update cached key ' + t.key });
		return true;
	}
}
