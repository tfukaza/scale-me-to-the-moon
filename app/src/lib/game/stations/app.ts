import type { InstalledHop } from '../../factory/connections';
import { cacheFor, datasetFor } from '../../factory/records';
import type { Hop } from '../../factory/request-path';
import { cacheWrites, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { ReplyContext, Station } from '../engine/station';

import { serveInTurn } from './processor';
import { routeStore, selfFetching, send, stores, targets } from './routing';

/**
 * An application server. It decides where each request's data comes from: the cache that owns the key, or a
 * database. It also does the caller's half of every cache policy: querying the database after a miss, filling
 * the cache with what came back, and updating or deleting a cached copy after an edit commits.
 */
export interface ApplicationOperation {
	work(trace: Trace, app: Machine, kernel: Kernel): number;
	route(kernel: Kernel, trace: Trace, app: Machine, at: number): void;
}
export type Application = Partial<Record<NonNullable<Trace['op']>, ApplicationOperation>>;
export class AppStation implements Station {
	constructor(private readonly operations: Application = {}) {}
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity, this.operations[trace.op ?? 'page']?.work(trace, node, k) ?? 1);
	}

	serve(t: Trace, app: Machine, at: number, _hop: Hop, k: Kernel) {
		const operation = this.operations[t.op ?? 'page'];
		if (operation) return operation.route(k, t, app, at);
		if (t.op && t.op !== 'page') return k.path.reject(t, at, 'Unsupported application operation.');
		const cache = cacheFor(targets(k, app), t.key);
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
		else routeStore(k, t, app, at);
	}

	returned(t: Trace, app: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: Kernel) {
		if (reply.miss) {
			// Cache-aside: the cache had no copy, so the app queries its own store and fills the cache afterwards.
			t.path!.pop();
			routeStore(k, t, app, at, link.to, link);
			return true;
		}
		if (t.kind === 'edit' && t.committed && !t.failure && this.afterCommit(t, app, at, link, k)) return true;
		const fill = reply.fill;
		if (!fill || t.failure || fill.aside?.from !== link.from) return false;
		const deadline = k.deadline(t);
		send(k, fill.aside, at, cable => ({ kind: 'fill', cable, fill, deadline }), deadline);
		return false;
	}

	/**
	 * Runs when a committed edit's reply comes back from the database. The app updates or deletes the key's
	 * cached copy as that cache's write policy says. Returns true when the reply waits for the cache.
	 */
	private afterCommit(t: Trace, app: Machine, at: number, link: InstalledHop, k: Kernel) {
		if (!t.dataset) return false;
		const cache = cacheFor(targets(k, app), t.key);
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
