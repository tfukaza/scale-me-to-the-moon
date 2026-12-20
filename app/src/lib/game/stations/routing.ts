import type { InstalledHop } from '../../factory/connections';
import { isPooler, readsThrough, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Kernel } from '../engine/kernel';
import type { Message } from '../engine/station';

/** The machines `n` has a cable to. */
export function targets(k: Kernel, n: Machine) { return k.graph.from(n.id); }

/**
 * Data stores a machine can query: its direct outputs, with each connection pooler replaced by the
 * stores behind it. Allocates only when a pooler is connected.
 */
export function stores(k: Kernel, n: Machine, direct = targets(k, n)): readonly Machine[] {
	if (!direct.some(isPooler)) return direct;
	const reachable: Machine[] = [];
	for (const target of direct) {
		if (!isPooler(target)) reachable.push(target);
		else for (const store of targets(k, target)) if (!reachable.includes(store)) reachable.push(store);
	}
	return reachable;
}

/** The next machine toward database `writer`: the database itself or a pooler in front of it. */
export function towards(k: Kernel, from: Machine, writer: string) {
	const direct = targets(k, from);
	return direct.find(n => n.id === writer) ?? direct.find(n => isPooler(n) && targets(k, n).some(m => m.id === writer));
}

/** A read-through cache cabled to a database fetches its own misses; any other cache is filled by its caller. */
export function selfFetching(k: Kernel, cache: Machine) {
	return readsThrough(cache) && (!!cache.writerId || stores(k, cache).some(n => n.kind === 'primary' || n.kind === 'replica'));
}

/** Sends a message over `cable`; false when the cable cannot take it. */
export function send(k: Kernel, cable: InstalledHop, at: number, message: (cable: InstalledHop) => Message, deadline = Infinity) {
	const arrives = k.path.transport.transfer(cable, at, deadline);
	if (arrives === null) return false;
	k.sent?.(cable.from + '>' + cable.to);
	k.schedule(arrives.due, { ...message(cable), dropped: arrives.dropped, droppedPacket: arrives.packet });
	return true;
}

/**
 * Sends a query from `source` to the store that should answer it. `cache` names the cache the answer fills,
 * and `aside` the cable the caller fills it over when the cache does not fetch for itself. `direct` narrows the
 * machines `source` may use to those one Call is cabled to, and `chooser` stands in for `source` when picking among them.
 */
export function routeStore(k: Kernel, t: Trace, source: Machine, at: number, cache?: string, aside?: InstalledHop,
	direct = targets(k, source), chooser = source) {
	const reachable = stores(k, source, direct);
	k.advanceRecords(at);
	const db = k.records.target(chooser, reachable, k.board, t.kind, t.key, t.id, { dataset: t.expectedDataset, version: t.expected });
	if (!db) {
		const missed = cache ? k.graph.machine(cache) : undefined;
		const reason = t.kind === 'edit' && reachable.some(n => n.kind === 'replica') ? 'Read-only replica. No connected writer.'
			: missed && !readsThrough(missed) && source.kind === 'app'
				? missed.label + ' missed key ' + t.key + ' and ' + source.label + ' has no database cable. ' + missed.label + ' does not fetch from a database on its own.'
				: 'No source for key ' + t.key + ' from ' + source.label + '.';
		return k.path.reject(t, at, reason);
	}
	t.shard = (db.kind === 'replica' && db.sourceId ? k.graph.machine(db.sourceId)?.shard : db.shard) || undefined;
	const reason = t.kind === 'edit' ? 'Commit edit to writer' : db.kind === 'replica' ? 'Read selected replica' : 'Read configured writer';
	// A store reached only through a pooler is queried on one of the pooler's connections.
	const pooler = direct.includes(db) ? undefined : direct.find(target => isPooler(target) && targets(k, target).includes(db));
	if (pooler) k.path.hop(t, source, pooler, at, { role: 'pool', store: db.id, cache, aside, reason });
	else k.path.hop(t, source, db, at, { role: 'store', via: source.id, cache, aside, reason });
}
