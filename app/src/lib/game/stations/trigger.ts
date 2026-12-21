import type { InstalledHop } from '../service/connections';
import type { EventName, FloorEvent, RowChange } from '../service/request-path';
import type { Hop } from '../service/request-path';
import type { Job, Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Message, Station } from '../engine/station';
import type { Row } from '../resources/rows';
import { tableOf } from '../resources/store-model';
import { databaseRow } from '../service/store-reading';
import { serveInTurn } from './processor';
import { send, targets, viaRouter } from './routing';

/** How many triggered requests one event may set off in a row before a trigger refuses the next. */
export const triggerChainCap = 8;

/** A request the floor makes for itself at `source`, ready to send. */
export function internalTrace(k: Kernel, source: Machine, at: number, fields: Pick<Trace, 'kind' | 'key'> & Partial<Trace>): Trace {
	return {
		id: k.trayId(), start: at, version: 0, expected: 1, ms: 0, ok: false, source: source.id,
		steps: [{ name: source.label, node: source.id, kind: source.kind, wait: 0 }], ...fields,
	};
}

/**
 * Sends `job` from `from` to each machine it is cabled to: its endpoint to a server platform, Router or load
 * balancer, its statement to a database or cache. The request is about row `key`, carries `body` when there is one, and is `depth` triggered requests deep.
 */
export function sendJob(k: Kernel, from: Machine, job: Job, key: number, at: number, depth: number, reason: string, body?: Row) {
	for (const target of targets(k, from)) {
		const data = target.kind === 'primary' || target.kind === 'datarouter' || target.kind === 'cache';
		const statement = data ? job.statement : undefined;
		if (data ? !statement : (target.kind !== 'app' && target.kind !== 'balance' && target.kind !== 'router') || job.endpoint === undefined) continue;
		const t = internalTrace(k, from, at, {
			kind: statement && statement.verb !== 'select' ? 'edit' : 'read', key, op: 'page', depth,
			...(statement ? { statement } : { endpoint: job.endpoint }), ...(body ? { body } : {}),
		});
		if (depth > triggerChainCap) { k.path.fail(t, at, from.label + ' stopped a chain of ' + triggerChainCap + ' triggered requests.'); continue; }
		if (target.kind === 'datarouter') viaRouter(k, t, from, target, at);
		else k.path.hop(t, from, target, at, { via: from.id, reason: reason + (statement ? '' : ' · ' + job.endpoint) });
	}
}

const up = 1, busy = 2;
const hasJob = (rule: Machine['trigger']) => !!rule && (!!rule.statement || rule.endpoint !== undefined);

/**
 * A trigger. Every building cabled to it reports over that event cable: a database each row it saves, a cache each
 * key it drops. Each second the trigger also checks every building it listens to: whether it has power, and whether
 * the requests waiting at it reached the trigger's threshold (`busy`) or fell back below it (`calm`).
 *
 * Set to an event, it sends its job (an endpoint to the server platforms it is cabled to, a statement to the
 * databases and caches) each time that event happens. Unset, it copies each changed row to the databases and caches it
 * is cabled to as an UPSERT, which lands unless a newer version is already there; before the first change reaches a
 * newly cabled database it sends a snapshot of the rows the source holds. A cache gets no snapshot: it keeps only
 * what changes from then on. A chain of triggered requests stops at `triggerChainCap`.
 */
export class TriggerStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, _node: Machine, at: number, _hop: Hop, k: Kernel) {
		k.path.reject(t, at, 'A trigger takes no requests: it hears events over its event cables.');
	}

	receive(message: Message, trigger: Machine, at: number, k: Kernel) {
		if ((message.kind !== 'change' && message.kind !== 'event') || !k.online(trigger.id, at)) return false;
		const rule = trigger.trigger;
		if (message.kind === 'event') {
			if (rule?.on === message.event.name) this.fire(trigger, message.event.name, message.event.key, message.event.depth, at, k);
			return true;
		}
		const { change } = message;
		if (rule?.on !== undefined && rule.on !== 'change') return true;
		if (hasJob(rule)) {
			this.fire(trigger, 'change', change.key, change.depth, at, k, change.record.values);
			return true;
		}
		for (const target of targets(k, trigger)) {
			if (target.kind === 'cache') { this.apply(trigger, target, change, at, k); continue; }
			if (target.kind !== 'primary' || target.id === change.source && !change.rows) continue;
			this.sync(trigger, target, change.source, at, k);
			this.apply(trigger, target, change, at, k);
		}
		return true;
	}

	/** Each second: checks the buildings it listens to, and sends a snapshot to each target cabled since its last. */
	wake(trigger: Machine, at: number, k: Kernel) {
		if (!k.online(trigger.id, at)) return;
		this.check(trigger, at, k);
		if (!trigger.snapshot || hasJob(trigger.trigger)) return;
		for (const target of targets(k, trigger)) {
			if (target.kind !== 'primary') continue;
			for (const source of k.board.nodes) if (source.kind === 'primary' && source.id !== target.id && this.hears(k, source.id, trigger)) this.sync(trigger, target, source.id, at, k);
		}
	}

	/** Its memory of which targets have their snapshot and what it last saw is gone. */
	powerLost(trigger: Machine, _at: number, k: Kernel) {
		const memory = k.memory(trigger.id);
		delete memory.synced;
		delete memory.seen;
	}

	/** A health check of every building cabled to the trigger: a change from what it saw last is an event. The first look only notes what it sees. */
	private check(trigger: Machine, at: number, k: Kernel) {
		const rule = trigger.trigger;
		if (!rule?.on || rule.on === 'change' || rule.on === 'expired' || rule.on === 'evicted') return;
		const memory = k.memory(trigger.id);
		for (const [from, to] of k.board.links) {
			if (to !== trigger.id) continue;
			const online = k.online(from, at);
			const now = (online ? up : 0) | (online && k.queued(from) >= rule.above ? busy : 0);
			const before = (memory.seen ??= {})[from];
			memory.seen[from] = now;
			if (before === undefined || before === now) continue;
			const name: EventName | undefined = (before & up) !== (now & up) ? (now & up ? 'up' : 'down')
				: (now & busy ? 'busy' : 'calm');
			if (name === rule.on) this.fire(trigger, name, undefined, 0, at, k);
		}
	}

	/** The event the trigger is set to happened: it sends its job, about the event's row or else its own run count. */
	private fire(trigger: Machine, name: 'change' | EventName, key: number | undefined, depth: number, at: number, k: Kernel, body?: Row) {
		const rule = trigger.trigger;
		if (!rule || !hasJob(rule)) return;
		const memory = k.memory(trigger.id), run = memory.runs = (memory.runs ?? 0) + 1;
		sendJob(k, trigger, rule, key ?? run, at, depth + 1, 'On ' + name, body);
	}

	private hears(k: Kernel, source: string, trigger: Machine) {
		return k.board.links.some(([from, to]) => from === source && to === trigger.id);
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
		const table = tableOf(db, k.board);
		if (target.emptyStore && !db.emptyStore && table) for (let key = 0; key < table.rows; key++) {
			if (rows[key]) continue;
			const record = databaseRow(db, table, key, k.board, k.records);
			if (record) rows[key] = record;
		}
		this.apply(trigger, target, { source, table: db.table, key: 0, record: { version: 0 }, depth: 0, rows }, at, k);
	}

	/**
	 * Sends `target` the changed row as an UPSERT that lands unless a newer one is there. A deleted row is a DELETE of a
	 * cache's copy; a database keeps the deletion as the row's newest version.
	 */
	private apply(trigger: Machine, target: Machine, change: RowChange, at: number, k: Kernel) {
		const rows = change.rows ? Object.keys(change.rows).length : 1;
		const verb = change.record.deleted && target.kind === 'cache' ? 'delete' : 'apply';
		const t = internalTrace(k, trigger, at, {
			kind: 'edit', key: change.key, version: change.record.version, depth: change.depth + 1, op: 'page',
			statement: { verb, table: change.table ?? '' }, recordDeleted: change.record.deleted, work: Math.max(1, rows),
			...(change.record.values ? { body: change.record.values } : {}), ...(change.rows ? { snapshot: change.rows } : {}),
		});
		if (!change.table) delete t.statement;
		if (t.depth! > triggerChainCap) return k.path.fail(t, at, trigger.label + ' stopped a chain of ' + triggerChainCap + ' triggered requests.');
		k.path.hop(t, trigger, target, at, { via: trigger.id, reason: change.rows ? 'Snapshot of ' + rows + ' rows' : 'Apply the saved row' });
	}
}

/** Reports a row `db` saved to every trigger listening to it. Costs nothing when none is. */
export function raiseChange(k: Kernel, db: Machine, change: RowChange, at: number) {
	for (const next of k.graph.listeners(db.id))
		send(k, k.graph.hop(db.id, next.id), at, (cable: InstalledHop) => ({ kind: 'change', change, cable }));
}

/** Reports `event` at `source` to every trigger listening to it. Costs nothing when none is. */
export function raiseEvent(k: Kernel, source: Machine, event: FloorEvent, at: number) {
	for (const next of k.graph.listeners(source.id))
		send(k, k.graph.hop(source.id, next.id), at, (cable: InstalledHop) => ({ kind: 'event', event, cable }));
}
