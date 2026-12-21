import type { InstalledHop } from '../service/connections';
import { isPooler, readsThrough, type Machine } from '../service/topology';
import { requestField, saving, type Trace } from '../service/workload';
import { routed } from '../resources/route-rules';
import type { Kernel } from '../engine/kernel';
import type { Message } from '../engine/station';

/** The machines `n` has a cable to. */
export function targets(k: Kernel, n: Machine) { return k.graph.from(n.id); }

/**
 * Data stores a machine can query: its direct outputs, with each connection pooler replaced by the
 * stores behind it. Allocates only when a pooler is connected.
 */
const passesOn = (n: Machine) => isPooler(n) || n.kind === 'datarouter';
export function stores(k: Kernel, n: Machine, direct = targets(k, n)): readonly Machine[] {
	if (!direct.some(passesOn)) return direct;
	const reachable: Machine[] = [];
	for (const target of direct) {
		if (!passesOn(target)) reachable.push(target);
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
	return readsThrough(cache) && (!!cache.writerId || stores(k, cache).some(n => n.kind === 'primary'));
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
	const router = direct.find(n => n.kind === 'datarouter');
	if (router) return viaRouter(k, t, source, router, at, cache, aside);
	const reachable = stores(k, source, direct);
	const saves = saving(t);
	// A read asked of the store by a request that came to save is still a read.
	const db = k.records.target(chooser, reachable, k.board, saves ? 'edit' : t.kind === 'edit' ? 'read' : t.kind, t.key, t.id);
	if (!db) {
		const missed = cache ? k.graph.machine(cache) : undefined;
		const copy = saves ? reachable.find(n => n.readOnly) : undefined;
		const reason = copy ? copy.label + ' is read-only.'
			: missed && !readsThrough(missed) && source.kind === 'app'
				? missed.label + ' missed key ' + t.key + ' and ' + source.label + ' has no database cable. ' + missed.label + ' does not fetch from a database on its own.'
				: 'No source for key ' + t.key + ' from ' + source.label + '.';
		return k.path.reject(t, at, reason);
	}
	t.shard = db.shard || undefined;
	const reason = saves ? 'Commit edit to writer' : db.readOnly ? 'Read the copy' : 'Read configured writer';
	// A store reached only through a pooler is queried on one of the pooler's connections.
	const pooler = direct.includes(db) ? undefined : direct.find(target => isPooler(target) && targets(k, target).includes(db));
	if (pooler) k.path.hop(t, source, pooler, at, { store: db.id, cache, aside, reason });
	else k.path.hop(t, source, db, at, { via: source.id, cache, aside, reason });
}

/**
 * Sends a query from `source` through data router `router`, which picks the database by its rules (by the statement's
 * verb or table, say), in turn, and carries the query there. A query no rule holds for goes to every database the
 * router reaches in turn.
 */
export function viaRouter(k: Kernel, t: Trace, source: Machine, router: Machine, at: number, cache?: string, aside?: InstalledHop) {
	const fields = (field: string) => field === 'table' ? t.statement?.table : requestField(t, field);
	const verb = String(requestField(t, 'verb'));
	const db = routed(targets(k, router), router.routes, fields, k.cursor(router.id));
	if (!db) return k.path.reject(t, at, router.label + ' has no database for ' + verb.toUpperCase() + '.');
	t.shard = db.shard || undefined;
	k.path.hop(t, source, router, at, { store: db.id, cache, aside, reason: 'Route ' + verb.toUpperCase() + ' to ' + db.label });
}
