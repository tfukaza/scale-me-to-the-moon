import { appPoolSize, appPoolWaitMs, connectionEfficiency, coresPerLevel, defaultMaxConnections, defaultPooler } from '../service/connection-pool';
import { reserveService, setLanes } from '../service/machine-service';
import { machineDataset, type StoredRecord } from '../service/records';
import type { Hop } from '../service/request-path';
import { isPooler, type Machine } from '../service/topology';
import { saving, type Trace } from '../service/workload';
import type { Board } from '../service/topology';
import { holds, seedRow, type Condition, type TableDef } from '../resources/statement';
import type { Row, Value } from '../resources/rows';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Admission, Message, Station } from '../engine/station';
import { rowLockMs } from '../resources/locks';
import { indexWriteMs, rowReadBaseMs, rowScanMs, rowWriteMs } from '../resources/rows';
import { queueFull, serviceRate } from './processor';
import { raiseChange } from './trigger';

/** A list read's work beside a keyed read's: the same seek, then one scan step for each row. */
const listWork = (rows: number) => (rowReadBaseMs + rowScanMs * rows) / (rowReadBaseMs + rowScanMs);

/** The table `db` holds, on a floor that declares its tables. */
export const tableOf = (db: Machine, board: Board) => db.table === undefined ? undefined : board.tables?.find(t => t.name === db.table);

const none: readonly Condition[] = [];
const byColumn = new Map<string, readonly Condition[]>();
const keyRead = (c: Condition, table?: TableDef) => !!table && c.field === table.key && c.op === '=' && 'from' in c && c.from === table.key;
/**
 * The conditions a select finds its rows by: its statement's WHERE, or else the request class's own column, equal to
 * the value the request gives for it. None means the request's own row, by the table's key, and so does a lone
 * `key = :key`.
 */
function conditionsOf(t: Trace, table?: TableDef): readonly Condition[] {
	const where = t.statement?.where;
	if (where?.length) return where.length === 1 && keyRead(where[0], table) ? none : where;
	if (!t.column || t.column === table?.key) return none;
	let made = byColumn.get(t.column);
	if (!made) byColumn.set(t.column, made = [{ field: t.column, op: '=', from: t.column }]);
	return made;
}
/** The rows of the table the query is asked of. */
const tableRows = (t: Trace, table?: TableDef) => (t.statement && table ? table.rows : t.tableRows) ?? 1;

/** Whether `db` has to read the whole table for `t`: no condition is an `=` on the key or on a column `db` keeps an index on. */
function scans(t: Trace, db: Machine, table?: TableDef) {
	if (saving(t)) return false;
	const where = conditionsOf(t, table);
	return where.length > 0 && !where.some(c => c.op === '=' && (c.field === table?.key || db.indexes?.includes(c.field)));
}

const scanNote = (t: Trace, table?: TableDef) =>
	'Scan of ' + tableRows(t, table) + ' rows: no index on ' + [...new Set(conditionsOf(t, table).map(c => c.field))].join(', ');

/** What the request gives for `column`: its own row's number, its customer, or a value of the row it carries. */
function given(t: Trace, table: TableDef, column: string): Value | undefined {
	return column === table.key ? t.key : column === table.owner ? t.user : t.body?.[column];
}

/**
 * The work a query is for `db`, in keyed reads' worth. A write also updates every index the database keeps. A read
 * by a column with no index scans the whole table; a list read seeks once and then scans the rows it lists.
 */
function queryWork(t: Trace, db: Machine, table?: TableDef) {
	if (saving(t)) return db.indexes?.length ? (t.work ?? 1) * (1 + db.indexes.length * indexWriteMs / rowWriteMs) : t.work;
	if (scans(t, db, table)) return (t.work ?? 1) * listWork(tableRows(t, table));
	return t.list ? (t.work ?? 1) * listWork(t.rows ?? 1) : t.work;
}

/** How long `t` holds the lock of the row it changes, in ms. Undefined when it takes none. */
const lockHold = (t: Trace) => t.op === 'view' ? rowLockMs : saving(t) ? t.lockMs : undefined;

/** The pool a caller keeps to each database: a pooler's server pool, or one pool per application process. */
function callerPool(caller: Machine) {
	return isPooler(caller) ? caller.connections ?? defaultPooler : { pool: appPoolSize * caller.level, waitMs: appPoolWaitMs };
}

/**
 * A database, writable or read-only (a copy a trigger keeps). A query arrives on one of its caller's pooled connections, runs on
 * one core, and slows down when more connections are busy than the database serves at full speed.
 */
export class DatabaseStation implements Station {
	admit(t: Trace, db: Machine, at: number, hop: Hop, k: Kernel, c: Capacity): Admission {
		const state = c.machine(db.id);
		const via = hop.via ? k.graph.machine(hop.via) : undefined;
		const pool = via && c.pool(via.id, db.id, callerPool(via));
		const grant = pool ? pool.reserve(at) : undefined;
		if (pool && via && !grant)
			return { failure: via.label + ' waited too long for a free database connection.', wait: 0 };
		if (grant && grant.slot < 0) {
			// The caller has to open a new connection, and the database has to accept it.
			if (c.opened(db.id) >= (db.maxConnections ?? defaultMaxConnections)) {
				const second = c.second();
				if (state.refusals?.second === second) state.refusals.count++;
				else state.refusals = { second, count: 1 };
				return { failure: db.label + ' refused a new connection: too many clients already.', wait: 0 };
			}
			c.open(db.id);
		}
		const start = grant?.start ?? at;
		const table = tableOf(db, k.board);
		const cores = coresPerLevel * db.level;
		if (state.lanes?.length !== cores) setLanes(state, cores, at);
		c.window(db.id).ask(Math.floor(at / 1000));
		const efficiency = pool ? connectionEfficiency(c.activeConnections(db.id, start), db.level) : 1;
		const slot = reserveService(state, start, serviceRate(db, c) * efficiency, c.patience(t, at), queryWork(t, db, table));
		if (typeof slot === 'string') {
			if (grant) pool!.commit(grant, start);
			const full = queueFull(db, at, c);
			// The reason names the scan, so the customer's failure says what filled the queue.
			return scans(t, db, table) ? { ...full, failure: full.failure + ' ' + scanNote(t, table) + '.' } : full;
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
		t.dataset = machineDataset(db, k.board);
		const table = tableOf(db, k.board), s = t.statement;
		if (s && table && s.table !== table.name) return k.path.reject(t, at, db.label + ' holds no table named ' + s.table + '.');
		// A database that holds a declared table answers statements: a Query that is not set asks it nothing.
		if (table && !s) return k.path.reject(t, at, db.label + ' was sent no statement. Set what the Query asks.');
		if (scans(t, db, table)) t.steps.at(-1)!.operation = scanNote(t, table);
		let record: StoredRecord | undefined;
		if (saving(t)) {
			if (db.kind !== 'primary') return k.path.reject(t, at, 'Former writer fenced before commit.');
			// A read-only database takes only rows saved elsewhere, which arrive with their version.
			const copied = !!t.snapshot || (s?.verb === 'apply' && !!t.version);
			if (db.readOnly && !copied) return k.path.reject(t, at, db.label + ' is read-only.');
			if (t.snapshot) {
				// A snapshot brings every row of a table saved elsewhere: each lands unless a newer one is already here.
				for (const key in t.snapshot) this.land(db, Number(key), t.snapshot[key], t, at, k);
				t.committed = true;
				return k.path.reply(t, at);
			}
			// An `apply` brings a row saved elsewhere, with its version: it lands unless a newer one is already here.
			if (s?.verb === 'apply' && t.version) {
				this.land(db, t.key, { version: t.version, ...(t.body ? { values: t.body } : {}) }, t, at, k);
				record = k.records.read(db, t.key);
			} else {
				record = k.records.write(db.id, t.key, at, t.body);
				raiseChange(k, db, { source: db.id, table: db.table, key: t.key, record, depth: t.depth ?? 0 }, at);
			}
			t.committed = true;
			t.result = t.body;
		} else record = k.records.read(db, t.key);
		if (!record) return k.path.reject(t, at, db.label + ' holds no rows.');
		t.version = record.version;
		// A list read brings back every row of the page; a keyed read brings one.
		t.got = t.list ? t.rows ?? 1 : 1;
		if (table && !saving(t)) {
			const where = s ? conditionsOf(t, table) : none;
			if (where.length) {
				// A select by conditions answers with the rows that pass all of them, up to its limit.
				for (const c of where) if ('from' in c && given(t, table, c.from) === undefined)
					return k.path.reject(t, at, 'The request gives no value for ' + c.from + '.');
				const found = this.matching(db, table, where, t, s?.limit, k);
				t.got = found.count;
				t.result = found.first;
			} else t.result = this.row(db, table, t.key, k);
			record = { ...record, ...(t.result ? { values: t.result } : {}) };
		}
		if (t.got > 1) record = { ...record, rows: t.got };
		if (t.kind === 'author' && k.board.authorPrimary && t.expectedDataset && t.expectedDataset !== t.dataset)
			return k.path.reject(t, at, 'Connected writer belongs to another dataset.');
		k.path.reply(t, at, hop.cache && t.dataset ? { cache: hop.cache, aside: hop.aside, dataset: t.dataset, key: t.key, record } : undefined);
	}

	/** Stores a row saved elsewhere unless `db` holds a newer one, and reports it when it lands. */
	private land(db: Machine, key: number, record: StoredRecord, t: Pick<Trace, 'depth'>, at: number, k: Kernel) {
		if (k.records.put(db.id, key, record, at))
			raiseChange(k, db, { source: db.id, table: db.table, key, record, depth: t.depth ?? 0 }, at);
	}

	/** The values of row `key` as `db` holds them: what was last saved there, or what the row started with. */
	private row(db: Machine, table: TableDef, key: number, k: Kernel): Row {
		return k.records.read(db, key)?.values ?? seedRow(table, key, k.board.users);
	}
	/** The rows of `db` that pass every condition of `where` for request `t`, up to `limit`: how many, and the first. */
	private matching(db: Machine, table: TableDef, where: readonly Condition[], t: Trace, limit: number | undefined, k: Kernel) {
		let count = 0, first: Row | undefined, row: Row = {};
		const fields = (field: string) => row[field], request = (field: string) => given(t, table, field);
		for (let key = 0; key < table.rows && (!limit || count < limit); key++) {
			row = this.row(db, table, key, k);
			if (!where.every(c => holds(c, fields, request))) continue;
			first ??= row;
			count++;
		}
		return { count, first };
	}

	/** A flushed edit from a write-behind cache is written when it reaches the primary it was meant for. */
	receive(message: Message, db: Machine, at: number, k: Kernel) {
		if (message.kind !== 'flush' || !k.online(db.id, at)) return false;
		const { write } = message;
		if (db.id !== write.writer || db.kind !== 'primary') return false;
		this.land(db, write.key, write.record, {}, at, k);
		return true;
	}
}
