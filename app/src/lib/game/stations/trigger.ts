import type { InstalledHop } from '../service/connections';
import type { RowChange } from '../service/request-path';
import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Message, Station } from '../engine/station';
import { serveInTurn } from './processor';
import { send, targets } from './routing';

/** How many triggered saves one customer's save may set off in a row before a trigger refuses the next. */
export const triggerChainCap = 8;

/** A request the floor makes for itself at `source`, ready to send. */
export function internalTrace(k: Kernel, source: Machine, at: number, fields: Pick<Trace, 'kind' | 'key'> & Partial<Trace>): Trace {
	return {
		id: k.trayId(), start: at, version: 0, expected: 1, ms: 0, ok: false, source: source.id,
		steps: [{ name: source.label, node: source.id, kind: source.kind, wait: 0 }], ...fields,
	};
}

/**
 * A trigger. A database cabled to it reports each row it saves over that event cable; the trigger sends the row on
 * to every database it is cabled to as an UPSERT, which lands unless a newer version is already there. Before the
 * first change reaches a newly cabled database, it sends a snapshot of the rows the source holds. Cabled to a
 * database that feeds it again, its saves are refused past `triggerChainCap`.
 */
export class TriggerStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, _node: Machine, at: number, _hop: Hop, k: Kernel) {
		k.path.reject(t, at, 'A trigger takes no requests: it hears row changes over an event cable.');
	}

	receive(message: Message, trigger: Machine, at: number, k: Kernel) {
		if (message.kind !== 'change' || !k.online(trigger.id, at)) return false;
		const { change } = message;
		for (const target of targets(k, trigger)) {
			if (target.kind !== 'primary' || target.id === change.source && !change.rows) continue;
			this.sync(trigger, target, change.source, at, k);
			this.apply(trigger, target, change, at, k);
		}
		return true;
	}

	/** Each second, a target cabled since its last snapshot is sent one from every source the trigger hears. */
	wake(trigger: Machine, at: number, k: Kernel) {
		if (!trigger.snapshot || !k.online(trigger.id, at)) return;
		for (const target of targets(k, trigger)) {
			if (target.kind !== 'primary') continue;
			for (const source of k.board.nodes) if (source.id !== target.id && this.hears(k, source, trigger)) this.sync(trigger, target, source.id, at, k);
		}
	}

	/** Its memory of which targets have their snapshot is gone: every target is sent a fresh one. */
	powerLost(trigger: Machine, _at: number, k: Kernel) {
		delete k.memory(trigger.id).synced;
	}

	private hears(k: Kernel, source: Machine, trigger: Machine) {
		return source.kind === 'primary' && k.graph.from(source.id).some(n => n.id === trigger.id);
	}

	/** Sends `target` a snapshot of `source` unless it was sent one over the cable it has now. */
	private sync(trigger: Machine, target: Machine, source: string, at: number, k: Kernel) {
		if (!trigger.snapshot) return;
		const cable = k.graph.hop(trigger.id, target.id), memory = k.memory(trigger.id);
		const key = source + '>' + target.id;
		const installation = cable.installation ?? cable.from + '>' + cable.to;
		if ((memory.synced ??= {})[key] === installation) return;
		memory.synced[key] = installation;
		const db = k.graph.machine(source);
		if (!db) return;
		const rows = k.records.snapshot(db.id);
		this.apply(trigger, target, { source, table: db.table, key: 0, record: { version: 0 }, depth: 0, rows }, at, k);
	}

	private apply(trigger: Machine, target: Machine, change: RowChange, at: number, k: Kernel) {
		const rows = change.rows ? Object.keys(change.rows).length : 1;
		const t = internalTrace(k, trigger, at, {
			kind: 'edit', key: change.key, version: change.record.version, depth: change.depth + 1, op: 'page',
			statement: { verb: 'apply', table: change.table ?? '' }, work: Math.max(1, rows),
			...(change.record.values ? { body: change.record.values } : {}), ...(change.rows ? { snapshot: change.rows } : {}),
		});
		if (!change.table) delete t.statement;
		if (t.depth! > triggerChainCap) return k.path.fail(t, at, trigger.label + ' stopped a chain of ' + triggerChainCap + ' triggered saves.');
		k.path.hop(t, trigger, target, at, { via: trigger.id, reason: change.rows ? 'Snapshot of ' + rows + ' rows' : 'Apply the saved row' });
	}
}

/** Reports a row `db` saved to every trigger it is cabled to. Costs nothing when none is. */
export function raiseChange(k: Kernel, db: Machine, change: RowChange, at: number) {
	for (const next of k.graph.from(db.id)) {
		if (next.kind !== 'trigger') continue;
		send(k, k.graph.hop(db.id, next.id), at, (cable: InstalledHop) => ({ kind: 'change', change, cable }));
	}
}
