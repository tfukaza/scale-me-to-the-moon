import type { Kernel } from '../engine/kernel';
import type { Admission } from '../engine/station';
import { rowLockMs } from '../resources/locks';
import { tableOf } from '../resources/store-model';
import { DatabaseStation } from './database';
import { appPoolSize, appPoolWaitMs, connectionEfficiency, coresPerLevel, defaultMaxConnections, defaultPooler } from '../service/connection-pool';
import type { InstalledHop } from '../service/connections';
import type { Hop } from '../service/request-path';
import { isPooler, machines, serviceCapacity, type Machine } from '../service/topology';
import { saving, type Trace } from '../service/workload';
import { storeTransitMs } from '../traffic';
import { staleWalk, strandedWalk, abandonWalk } from './modules';

interface Pending {
	trace: Trace;
	wire: InstalledHop;
	hop: Omit<Hop, 'node'>;
	at: number;
	deadline: number;
}

interface Job {
	trace: Trace;
	work: number;
	row?: number;
	deadline: number;
	stage: 'cpu' | 'processing' | 'lock' | 'transaction' | 'disk' | 'pickup' | 'return';
	since: number;
	due?: number;
	diskEnd?: number;
	liftAt?: number;
	pickupAt?: number;
	miss?: boolean;
}

export interface PostgresState {
	/** Calls awaiting checkout, before the outbound crossing. Separate counts per caller. */
	pending: Pending[];
	waiting: Record<string, number>;
	/** Each admitted query lives here exactly once, including the one moving on the disk. */
	jobs: Job[];
	locks: Record<number, number>;
	next?: number;
	/** Busy intervals over the last second. */
	busy: { from: number; to: number }[];
}

const stateOf = (db: Machine, k: Kernel): PostgresState =>
	k.memory(db.id).postgres ??= { pending: [], waiting: {}, jobs: [], locks: {}, busy: [] };

function clientPool(caller: Machine, db: Machine, k: Kernel) {
	return k.capacity.pool(caller.id, db.id, isPooler(caller) ? caller.connections ?? defaultPooler
		: { pool: caller.poolSize ?? appPoolSize, waitMs: appPoolWaitMs });
}

function schedule(state: PostgresState, node: string, at: number, k: Kernel) {
	if (!Number.isFinite(at) || (state.next !== undefined && state.next <= at)) return;
	state.next = at;
	k.schedule(at, { kind: 'due', node });
}

export function postgresReading(state: PostgresState | undefined, now: number) {
	let coresBusy = 0, cpu = 0, locks = 0, disk = 0, ms = 0;
	if (state) {
		for (const j of state.jobs) {
			if (j.stage === 'processing') coresBusy++;
			if (j.stage === 'cpu') cpu++;
			if (j.stage === 'lock') locks++;
			if (j.stage === 'disk') disk++;
			if (j.diskEnd !== undefined) ms += now - Math.max(now - 1000, j.liftAt ?? j.since);
		}
		for (const span of state.busy) ms += Math.max(0, span.to - Math.max(now - 1000, span.from));
	}
	return { coresBusy, cpu, locks, disk, utilization: Math.round(100 * ms / Math.max(1, Math.min(1000, now))) };
}

/** The clock advances a query only when its current resource releases it. A blocked writer
 * owns neither a core nor the disk. Its connection stays checked out until the reply lands. */
export class PostgresStation extends DatabaseStation {
	/** Scratch space for one dispatch. All persistent lock ownership lives in the checkpoint. */
	private readonly writers = new Map<number, Job>();
	private readonly full = new Set<string>();

	connect(trace: Trace, caller: Machine, db: Machine, at: number, hop: Omit<Hop, 'node'>, k: Kernel) {
		if (!k.online(db.id, at)) return false;
		const state = stateOf(db, k), pool = clientPool(caller, db, k);
		const deadline = Math.min(k.capacity.patience(trace, at), at + pool.waitMs);
		const call = { trace, wire: k.graph.hop(caller.id, db.id), hop, at, deadline };
		if (!state.waiting[caller.id] && this.send(call, caller, db, at, k)) return true;
		state.pending.push(call);
		const count = state.waiting[caller.id] = (state.waiting[caller.id] ?? 0) + 1;
		pool.recordQueue(count);
		const stay = k.traffic?.enqueue(trace, caller.id, at), view = trace.walk?.view, step = view?.steps.at(-1);
		if (stay && step && view && trace.walk?.node === caller.id) stay.query = { cell: step.index, storey: view.storey ?? 0 };
		schedule(state, db.id, Math.max(at, deadline), k);
		return true;
	}

	private send(call: Pending, caller: Machine, db: Machine, at: number, k: Kernel) {
		const { wire, trace: t, hop } = call;
		const pool = clientPool(caller, db, k);
		const grant = pool.checkout(t.id, k.capacity.opened(db.id) < (db.maxConnections ?? defaultMaxConnections));
		if (grant === 'busy') return false;
		k.traffic?.dequeue(t.id, at);
		if (at > call.at) {
			pool.recordWait(at - call.at);
			t.steps.push({ name: caller.label, node: caller.id, kind: caller.kind, wait: Math.round(at - call.at), operation: 'Connection pool' });
		}
		if (grant === 'refused') {
			const state = k.memory(db.id), second = k.capacity.second();
			if (state.refusals?.second === second) state.refusals.count++;
			else state.refusals = { second, count: 1 };
			k.path.localFailure(t, at, wire, db.label + ' refused a new connection: too many clients already.', 'refused');
			return true;
		}
		t.lease = wire;
		const step = t.walk?.view.steps.at(-1);
		if (step && t.walk?.node === caller.id) step.depart = at;
		if (!k.path.offer(t, caller, db, at, hop)) k.path.fail(t, at, 'Cable buffer full or request deadline exceeded.', 'busy');
		return true;
	}

	private drain(state: PostgresState, db: Machine, at: number, k: Kernel) {
		let write = 0;
		// Once a pool fills, keep its remaining waiters in order while trying other callers.
		this.full.clear();
		for (const call of state.pending) {
			const { trace: t, wire, deadline } = call, caller = k.graph.machine(wire.from);
			if (!caller || !k.online(wire.from, at) || !k.graph.installed(wire) ||
				(t.walk && (staleWalk(t.walk, caller) || strandedWalk(t.walk, caller)))) {
				if (t.walk) abandonWalk(t.walk, at);
				k.path.fail(t, at, 'Connection lost while waiting for a database connection.', 'down');
			} else if (at > deadline || this.full.has(wire.from) || !this.send(call, caller, db, at, k)) {
				if (at < deadline) {
					this.full.add(wire.from);
					state.pending[write++] = call;
					schedule(state, db.id, deadline, k);
					continue;
				}
				clientPool(caller, db, k).recordWait(at - call.at, true);
				k.traffic?.dequeue(t.id, at);
				k.path.localFailure(t, at, wire, caller.label + ' timed out waiting for a database connection.', 'timeout');
			}
			if (--state.waiting[wire.from] === 0) delete state.waiting[wire.from];
		}
		state.pending.length = write;
		this.full.clear();
	}

	override admit(trace: Trace, db: Machine, at: number, hop: Hop, k: Kernel): Admission {
		if (!k.online(db.id, at)) return { failure: db.label + ' is down.', outcome: 'down', wait: 0 };
		const state = stateOf(db, k), table = tableOf(db, k.board);
		const key = table && (trace.body ?? trace.result)?.[table.key];
		const row = trace.op === 'view' || saving(trace) ? typeof key === 'number' ? key : trace.key : undefined;
		trace.steps.push({ name: db.label, node: db.id, kind: db.kind, wait: 0, operation: hop.reason });
		k.capacity.window(db.id).ask(Math.floor(at / 1000));
		const stay = k.traffic?.enqueue(trace, db.id, at);
		if (stay) stay.sql = {};
		state.jobs.push({ trace, work: this.work(trace, db, table) ?? 1, row, deadline: k.capacity.patience(trace, at), stage: 'cpu', since: at });
		this.due(db, at, k);
		return { held: true };
	}

	private resolve(j: Job, db: Machine, at: number, k: Kernel) {
		const result = this.execute(j.trace, db, at, k);
		if (result === 'miss') j.miss = true;
		else if (result) {
			j.trace.failure = result.failure;
			j.trace.outcome = 'refused';
		}
	}

	/** Advance completed phases first, then dispatch to available resources in eligibility order. */
	due(db: Machine, at: number, k: Kernel) {
		const state = k.memory(db.id).postgres;
		if (!state) return;
		if (!k.online(db.id, at)) return this.powerLost(db, at, k);
		if (state.next !== undefined && state.next <= at) state.next = undefined;
		if (state.pending.length) this.drain(state, db, at, k);
		let write = 0, cores = coresPerLevel * db.level, occupied = false;
		for (const j of state.jobs) {
			const t = j.trace;
			if (t.lease && (!k.graph.installed(t.lease) || !k.online(t.lease.from, at))) {
				if (j.row !== undefined && state.locks[j.row] === t.id) delete state.locks[j.row];
				k.path.fail(t, at, 'Database connection interrupted.', 'down');
				continue;
			}
			if (j.due !== undefined && j.due <= at) {
				j.due = undefined;
				if (j.stage === 'processing') {
					j.stage = j.row === undefined ? 'disk' : 'lock';
					j.since = at;
					if (j.row !== undefined && state.locks[j.row] === t.id)
						this.beginTransaction(j, at, k);
				} else if (j.stage === 'transaction') {
					j.stage = 'disk';
					j.since = at;
				} else if (j.stage === 'pickup') {
					this.resolve(j, db, at, k);
					j.stage = 'return';
					j.due = j.diskEnd;
				} else if (j.stage === 'return') {
					if (j.row !== undefined || t.op === 'count') this.resolve(j, db, at, k);
					if (j.row !== undefined) delete state.locks[j.row];
					const from = j.liftAt ?? j.since;
					const last = state.busy.at(-1);
					if (last?.to === from) last.to = at;
					else state.busy.push({ from, to: at });
					k.path.reply(t, at, j.miss);
					continue;
				}
			}
			if (j.stage === 'processing') cores--;
			if (j.diskEnd !== undefined) {
				occupied = true;
				if (j.stage === 'disk') this.beginDisk(j);
			}
			state.jobs[write++] = j;
		}
		state.jobs.length = write;
		let kept = 0;
		for (const span of state.busy) if (span.to > at - 1000) state.busy[kept++] = span;
		state.busy.length = kept;
		// CPU durations vary. The first waiter at a row can be a later arrival at the server.
		const writers = this.writers;
		writers.clear();
		for (const j of state.jobs) {
			if (j.stage !== 'lock' || j.row === undefined || state.locks[j.row] !== undefined) continue;
			const head = writers.get(j.row);
			if (!head || head.since > j.since) writers.set(j.row, j);
		}
		let ready: Job | undefined;
		for (const j of state.jobs) {
			const t = j.trace, sql = k.traffic?.queuedStay(t.id)?.sql;
			if (j.stage === 'cpu' && cores > 0) {
				cores--;
				const efficiency = connectionEfficiency(k.capacity.activeConnections(db.id, at), db.level);
				const duration = 1000 * j.work / machines.primary.capacity / efficiency;
				j.stage = 'processing';
				j.due = at + duration;
				if (sql) { sql.cpu = at; sql.processed = j.due; }
				k.capacity.window(db.id).serve(Math.floor(at / 1000), duration, efficiency);
				t.steps.at(-1)!.wait += Math.round(at - j.since);
			}
			if (j.row !== undefined && writers.get(j.row) === j) {
				state.locks[j.row] = t.id;
				t.steps.at(-1)!.wait += Math.round(at - j.since);
				this.beginTransaction(j, at, k);
			}
			if (j.stage === 'disk' && (!ready || j.since < ready.since)) ready = j;
		}
		writers.clear();
		if (!occupied) {
			// Ready disk work keeps its place. When the lift would sit idle, it can
			// take a query already doing CPU or transaction work into the spindle.
			const job = ready ?? state.jobs.find(j => j.stage === 'transaction' ||
				(j.stage === 'processing' && (j.row === undefined || state.locks[j.row] === undefined)));
			if (job) this.boardLift(job, state, db, at, k);
		}
		write = 0;
		for (const j of state.jobs) {
			if (j.due === undefined && j.deadline <= at) {
				const t = j.trace;
				if (j.row !== undefined && state.locks[j.row] === t.id) delete state.locks[j.row];
				const stage = j.stage === 'lock' ? 'row lock on ' + (t.op === 'view' ? 'video ' : 'key ') + j.row : j.stage === 'cpu' ? 'CPU' : 'disk';
				const scan = this.scan(t, db, tableOf(db, k.board));
				k.traffic?.dequeue(t.id, at);
				t.steps.at(-1)!.wait += Math.round(at - j.since);
				k.path.reject(t, at, db.label + ' timed out waiting for ' + stage + '.' + (scan ? ' ' + scan + '.' : ''), 'timeout');
				schedule(state, db.id, at, k);
				continue;
			}
			state.jobs[write++] = j;
			schedule(state, db.id, j.due ?? j.deadline, k);
		}
		state.jobs.length = write;
		if (state.next !== undefined) {
			const cut = k.lostAt(db.id, at, state.next);
			if (cut !== undefined) schedule(state, db.id, cut, k);
		}
	}

	private lockHold(j: Job) {
		return j.trace.op === 'view' ? rowLockMs : j.trace.lockMs ?? 0;
	}

	private beginTransaction(j: Job, at: number, k: Kernel) {
		const hold = this.lockHold(j);
		j.since = at;
		j.stage = hold ? 'transaction' : 'disk';
		if (hold) j.due = at + hold;
		const sql = k.traffic?.activeStay(j.trace.id)?.sql;
		if (sql) {
			sql.locked ??= at;
			sql.ready = at + hold;
		}
	}

	private boardLift(j: Job, state: PostgresState, db: Machine, at: number, k: Kernel) {
		const t = j.trace;
		const diskMs = 1000 * j.work / serviceCapacity(db);
		const transit = storeTransitMs(0, diskMs);
		const preparedAt = (j.due ?? at) + (j.stage === 'processing' && j.row !== undefined ? this.lockHold(j) : 0);
		if (j.stage === 'disk') t.steps.at(-1)!.wait += Math.round(at - j.since);
		if (j.row !== undefined && state.locks[j.row] === undefined) {
			// Reserve the row before boarding so the lift can't wait on a
			// writer that needs the same lift to commit and release its lock.
			state.locks[j.row] = t.id;
			const sql = k.traffic?.queuedStay(t.id)?.sql;
			if (sql) sql.locked = at;
		}
		j.liftAt = at;
		j.diskEnd = preparedAt + diskMs;
		if (j.row === undefined && t.op !== 'count') j.pickupAt = j.diskEnd - transit;
		k.traffic?.startDisk(t.id, at, j.diskEnd, this.stroke(t, db.level), transit);
		if (j.stage === 'disk') this.beginDisk(j);
	}

	private beginDisk(j: Job) {
		j.stage = j.pickupAt === undefined ? 'return' : 'pickup';
		j.due = j.pickupAt ?? j.diskEnd;
	}

	edited(db: Machine, at: number, k: Kernel) {
		this.due(db, at, k);
	}

	powerLost(db: Machine, at: number, k: Kernel) {
		const state = k.memory(db.id).postgres;
		if (!state) return;
		delete k.memory(db.id).postgres;
		for (const list of [state.pending, state.jobs]) for (const { trace } of list)
			k.path.fail(trace, at, db.label + ' was offline during signal loss.', 'down');
	}

	load(db: Machine, at: number, k: Kernel) {
		const r = postgresReading(k.memory(db.id).postgres, at);
		return { busy: Math.max(r.utilization / 100, r.coresBusy / (coresPerLevel * db.level)), waiting: r.cpu + r.locks + r.disk };
	}
}
