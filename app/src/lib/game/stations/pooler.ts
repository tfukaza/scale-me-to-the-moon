import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Kernel } from '../engine/kernel';
import type { Message, Station } from '../engine/station';
import { serveInTurn } from './processor';
import { send, targets, towards } from './routing';
import type { Capacity } from '../engine/kernel';

/**
 * A database connection pooler such as PgBouncer. It carries each query on to the store chosen when the query
 * left its caller, on one of the pooler's own connections.
 */
export class PoolerStation implements Station {
	/** A pooler costs its clients only the wait for a server connection, which is charged at the database. */
	admit(_trace: Trace, _node: Machine, at: number) {
		return { start: at, end: at, waiting: 0 };
	}

	serve(t: Trace, pooler: Machine, at: number, hop: Hop, k: Kernel) {
		const db = hop.store ? k.graph.machine(hop.store) : undefined;
		if (!db || !targets(k, pooler).includes(db)) return k.path.reject(t, at, pooler.label + ' lost its connection to the database.');
		k.path.hop(t, pooler, db, at, { via: pooler.id, cache: hop.cache, aside: hop.aside, reason: hop.reason });
	}

	/** A flushed edit on its way to the database is passed on. */
	receive(message: Message, pooler: Machine, at: number, k: Kernel) {
		if (message.kind !== 'flush' || !k.online(pooler.id, at)) return false;
		const next = towards(k, pooler, message.write.writer);
		return !!next && send(k, k.graph.hop(pooler.id, next.id), at, onward => ({ ...message, cable: onward }));
	}
}

/**
 * A data router such as Pgpool-II. The query's caller asked it through its rules which database answers (see
 * `viaRouter`); it carries the query there on its own processor, and the reply comes back the way it went.
 */
export class DataRouterStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, router: Machine, at: number, hop: Hop, k: Kernel) {
		const db = hop.store ? k.graph.machine(hop.store) : undefined;
		if (!db || !targets(k, router).includes(db)) return k.path.reject(t, at, router.label + ' lost its cable to the database.');
		k.path.hop(t, router, db, at, { via: router.id, cache: hop.cache, aside: hop.aside, reason: hop.reason });
	}
}
