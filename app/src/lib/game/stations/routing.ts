import type { InstalledHop } from '../service/connections';
import { isPooler, type Machine } from '../service/topology';
import { requestField, saving, type Outcome, type Trace } from '../service/workload';
import { routed } from '../resources/route-rules';
import type { Kernel } from '../engine/kernel';
import type { Message } from '../engine/station';

/** Turns a query away before it leaves its caller: why, and the kind of failure. */
export type Refuse = (reason: string, outcome: Outcome) => void;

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

/** Sends a message over `cable`; false when the cable cannot take it. */
export function send(k: Kernel, cable: InstalledHop, at: number, message: (cable: InstalledHop) => Message, deadline = Infinity) {
	const arrives = k.path.transport.transfer(cable, at, deadline);
	if (arrives === null) return false;
	k.sent?.(cable.from + '>' + cable.to);
	k.schedule(arrives.due, { ...message(cable), dropped: arrives.dropped, droppedPacket: arrives.packet });
	return true;
}

/**
 * Sends a query from `source` to the database that should answer it. `direct` narrows the machines `source` may use
 * to those one Query is cabled to, and `chooser` stands in for `source` when picking among them.
 */
export function routeStore(k: Kernel, t: Trace, source: Machine, at: number, direct = targets(k, source), chooser = source,
	refuse: Refuse = (reason, outcome) => k.path.reject(t, at, reason, outcome)) {
	const router = direct.find(n => n.kind === 'datarouter');
	if (router) return viaRouter(k, t, source, router, at, refuse);
	const reachable = stores(k, source, direct);
	const saves = saving(t);
	// A read asked of the store by a request that came to save is still a read.
	const db = k.records.target(chooser, reachable, k.board, saves ? 'edit' : t.kind === 'edit' ? 'read' : t.kind, t.key, t.id);
	if (!db) {
		const copy = saves ? reachable.find(n => n.readOnly) : undefined;
		return copy ? refuse(copy.label + ' is read-only.', 'refused') : refuse('No source for key ' + t.key + ' from ' + source.label + '.', 'down');
	}
	t.shard = db.shard || undefined;
	const reason = saves ? 'Commit edit to writer' : db.readOnly ? 'Read the copy' : 'Read configured writer';
	// A store reached only through a pooler is queried on one of the pooler's connections.
	const pooler = direct.includes(db) ? undefined : direct.find(target => isPooler(target) && targets(k, target).includes(db));
	if (pooler) k.path.hop(t, source, pooler, at, { store: db.id, reason });
	else k.path.hop(t, source, db, at, { via: source.id, reason });
}

/**
 * Sends a query from `source` through data router `router`, which picks the database by its rules (by the statement's
 * verb or table, say), in turn, and carries the query there. A query that passes no database's conditions goes to the
 * databases with none, in turn.
 */
export function viaRouter(k: Kernel, t: Trace, source: Machine, router: Machine, at: number,
	refuse: Refuse = (reason, outcome) => k.path.reject(t, at, reason, outcome)) {
	const fields = (field: string) => field === 'table' ? t.statement?.table : requestField(t, field);
	const verb = String(requestField(t, 'verb'));
	const db = routed(targets(k, router), router.routes, fields, k.cursor(router.id));
	if (!db) return refuse(router.label + ' has no database for ' + verb.toUpperCase() + '.', 'refused');
	t.shard = db.shard || undefined;
	k.path.hop(t, source, router, at, { store: db.id, reason: 'Route ' + verb.toUpperCase() + ' to ' + db.label });
}
