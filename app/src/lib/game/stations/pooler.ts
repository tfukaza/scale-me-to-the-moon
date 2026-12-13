import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Kernel } from '../engine/kernel';
import type { Message, Station } from '../engine/station';
import { send, targets, towards } from './routing';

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
		k.path.hop(t, pooler, db, at, { role: 'store', via: pooler.id, cache: hop.cache, aside: hop.aside, reason: hop.reason });
	}

	/** A flushed edit on its way to the database is passed on. */
	receive(message: Message, pooler: Machine, at: number, k: Kernel) {
		if (message.kind !== 'flush' || !k.online(pooler.id, at)) return false;
		const next = towards(k, pooler, message.write.writer);
		return !!next && send(k, k.graph.hop(pooler.id, next.id), at, onward => ({ ...message, cable: onward }));
	}
}
