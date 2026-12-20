import { appPoolSize, appPoolWaitMs, connectionEfficiency, coresPerLevel, defaultMaxConnections, defaultPooler } from '../../factory/connection-pool';
import { reserveService, setLanes } from '../../factory/machine-service';
import { machineDataset, type StoredRecord } from '../../factory/records';
import type { Hop } from '../../factory/request-path';
import { isPooler, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Admission, Message, Station } from '../engine/station';
import { rowLockMs } from '../resources/locks';
import { indexWriteMs, rowReadBaseMs, rowScanMs, rowWriteMs } from '../resources/rows';
import { queueFull, serviceRate } from './processor';

/** A list read's work beside a keyed read's: the same seek, then one scan step for each row. */
const listWork = (rows: number) => (rowReadBaseMs + rowScanMs * rows) / (rowReadBaseMs + rowScanMs);

/** Whether `db` has to read the whole table for `t`: it finds its rows by a column `db` keeps no index on. */
const scans = (t: Trace, db: Machine) => t.kind !== 'edit' && !!t.column && !db.indexes?.includes(t.column);

const scanNote = (t: Trace) => 'Scan of ' + (t.tableRows ?? 1) + ' rows: no index on ' + t.column;

/**
 * The work a query is for `db`, in keyed reads' worth. A write also updates every index the database keeps. A read
 * by a column with no index scans the whole table; a list read seeks once and then scans the rows it lists.
 */
function queryWork(t: Trace, db: Machine) {
	if (t.kind === 'edit') return db.indexes?.length ? (t.work ?? 1) * (1 + db.indexes.length * indexWriteMs / rowWriteMs) : t.work;
	if (scans(t, db)) return (t.work ?? 1) * listWork(t.tableRows ?? 1);
	return t.list ? (t.work ?? 1) * listWork(t.rows ?? 1) : t.work;
}

/** How long `t` holds the lock of the row it changes, in ms. Undefined when it takes none. */
const lockHold = (t: Trace) => t.op === 'view' ? rowLockMs : t.kind === 'edit' ? t.lockMs : undefined;

/** The pool a caller keeps to each database: a pooler's server pool, or one pool per application process. */
function callerPool(caller: Machine) {
	return isPooler(caller) ? caller.connections ?? defaultPooler : { pool: appPoolSize * caller.level, waitMs: appPoolWaitMs };
}

/**
 * A database: a primary or a read replica. A query arrives on one of its caller's pooled connections, runs on
 * one core, and slows down when more connections are busy than the database serves at full speed.
 */
export class DatabaseStation implements Station {
	admit(t: Trace, db: Machine, at: number, hop: Hop, k: Kernel, c: Capacity): Admission {
		const state = c.machine(db.id);
		const via = hop.via ? k.graph.machine(hop.via) : undefined;
		const pool = via && c.pool(via.id, db.id, callerPool(via));
		const grant = pool ? pool.reserve(at) : undefined;
		if (pool && via && !grant) {
			c.refused(t, 'poolTimeouts');
			return { failure: via.label + ' waited too long for a free database connection.', wait: 0 };
		}
		if (grant && grant.slot < 0) {
			// The caller has to open a new connection, and the database has to accept it.
			if (c.opened(db.id) >= (db.maxConnections ?? defaultMaxConnections)) {
				const second = c.second();
				if (state.refusals?.second === second) state.refusals.count++;
				else state.refusals = { second, count: 1 };
				c.refused(t, 'connectionRefusals');
				return { failure: db.label + ' refused a new connection: too many clients already.', wait: 0 };
			}
			c.open(db.id);
		}
		if (pool) c.pooled(t, db.id);
		const start = grant?.start ?? at;
		const cores = coresPerLevel * db.level;
		if (state.lanes?.length !== cores) setLanes(state, cores, at);
		c.window(db.id).ask(Math.floor(at / 1000));
		const efficiency = pool ? connectionEfficiency(c.activeConnections(db.id, start), db.level) : 1;
		const slot = reserveService(state, start, serviceRate(db, c) * efficiency, c.patience(t, at),
			c.faults.incident, db.id, queryWork(t, db));
		if (typeof slot === 'string') {
			if (grant) pool!.commit(grant, start);
			const full = queueFull(db, at, c);
			// The reason names the scan, so the customer's failure says what filled the queue.
			return scans(t, db) ? { ...full, failure: full.failure + ' ' + scanNote(t) + '.' } : full;
		}
		c.window(db.id).serve(Math.floor(slot.start / 1000), slot.end - slot.start, efficiency);
		// A write then waits for its row's lock, still holding its connection, keeps the lock for its transaction and commits.
		const hold = lockHold(t);
		const end = hold ? k.locks.reserve(db.id + ':' + t.key, slot.end, hold, c.patience(t, at)) : slot.end;
		if (grant) pool!.commit(grant, end ?? c.patience(t, at));
		if (end === undefined)
			return { failure: db.label + ' timed out waiting for the row lock on ' + (t.op === 'view' ? 'video ' : 'key ') + t.key + '.', wait: c.patience(t, at) - at };
		const granted = end === slot.end ? slot : { ...slot, end, waiting: slot.waiting + end - slot.end - hold! };
		return grant && grant.start > at ? { ...granted, waitsAt: via!.id } : granted;
	}

	serve(t: Trace, db: Machine, at: number, hop: Hop, k: Kernel) {
		// A view increment or a batch of them commits a counter, not a record the workload reads back.
		if (t.op === 'count') k.views?.counted(t);
		if (t.op === 'view' || t.op === 'count') return k.path.reply(t, at);
		k.advanceRecords(at);
		t.dataset = machineDataset(db, k.board);
		if (scans(t, db)) t.steps.at(-1)!.operation = scanNote(t);
		let record: StoredRecord | undefined;
		if (t.kind === 'edit') {
			if (db.kind !== 'primary') return k.path.reject(t, at, 'Former writer fenced before commit.');
			const receipt = t.idempotencyKey ? k.receipts.get(t.idempotencyKey) : undefined;
			if (receipt && (receipt.dataset !== db.id || receipt.key !== t.key))
				return k.path.reject(t, at, 'Retry key belongs to a different record.');
			record = receipt?.record ?? k.records.write(db.id, t.key, at, t.headline);
			if (t.idempotencyKey) k.receipts.set(t.idempotencyKey, { dataset: db.id, key: t.key, record });
			t.committed = true;
			t.version = record.version;
			k.commit?.(t, !!receipt);
		} else record = k.records.read(db, t.key);
		if (!record) return k.path.reject(t, at, 'Replica is initializing.');
		t.version = record.version;
		t.headline = record.headline;
		// A list read brings back every row of the page; a keyed read brings one.
		t.got = t.list ? t.rows ?? 1 : 1;
		if (t.got > 1) record = { ...record, rows: t.got };
		if (t.kind === 'author' && k.board.authorPrimary && t.expectedDataset && t.expectedDataset !== t.dataset)
			return k.path.reject(t, at, 'Connected writer belongs to another dataset.');
		k.path.reply(t, at, hop.cache && t.dataset ? { cache: hop.cache, aside: hop.aside, dataset: t.dataset, key: t.key, record } : undefined);
	}

	/** A flushed edit from a write-behind cache is written when it reaches the primary it was meant for. */
	receive(message: Message, db: Machine, at: number, k: Kernel) {
		if (message.kind !== 'flush' || !k.online(db.id, at)) return false;
		const { write } = message;
		if (db.id !== write.writer || db.kind !== 'primary') return false;
		k.advanceRecords(at);
		k.records.put(write.writer, write.key, write.record, at);
		return true;
	}
}
