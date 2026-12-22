import { appPoolSize, appPoolWaitMs, connectionEfficiency, coresPerLevel, defaultMaxConnections, defaultPooler } from '../service/connection-pool';
import { reserveService, setLanes } from '../service/machine-service';
import { machineDataset, type StoredRecord } from '../service/records';
import type { Hop } from '../service/request-path';
import { isPooler, type Machine } from '../service/topology';
import { saving, type Trace } from '../service/workload';
import { holds, type Condition, type TableDef } from '../resources/statement';
import type { Row, Value } from '../resources/rows';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Admission, Station } from '../engine/station';
import { rowLockMs } from '../resources/locks';
import { indexWriteMs, rowReadBaseMs, rowScanMs, rowWriteMs } from '../resources/rows';
import { queueFull, serviceRate } from './processor';
import { raiseChange } from './trigger';
import { asyncAccess, mapWrite, schemaFields, tableOf, visibilityAt } from '../resources/store-model';
import { databaseRow, rowKeys, writeAddress } from '../service/store-reading';
import { nativeRead } from './native-store';
import { storeTransitMs, type StoreLoad, type StoreWork } from '../traffic';
export { tableOf } from '../resources/store-model';

/** A list read's work beside a keyed read's: the same seek, then one scan step for each row. */
const listWork = (rows: number) => (rowReadBaseMs + rowScanMs * rows) / (rowReadBaseMs + rowScanMs);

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
	return column === table.key ? t.key : column === table.owner ? t.user : t.queryValues?.[column] ?? t.body?.[column];
}

/**
 * The work a query is for `db`, in keyed reads' worth. A write also updates every index the database keeps. A read
 * by a column with no index scans the whole table; a list read seeks once and then scans the rows it lists.
 */
function queryWork(t: Trace, db: Machine, table?: TableDef) {
	if (saving(t)) {
		const indexes = (db.indexes?.length ?? 0) + Number(asyncAccess(db));
		return indexes ? (t.work ?? 1) * (1 + indexes * indexWriteMs / rowWriteMs) : t.work;
	}
	if (scans(t, db, table)) return (t.work ?? 1) * listWork(tableRows(t, table));
	return t.list ? (t.work ?? 1) * listWork(t.rows ?? 1) : t.work;
}

/** How long `t` holds the lock of the row it changes, in ms. Undefined when it takes none. */
const lockHold = (t: Trace) => t.op === 'view' ? rowLockMs : saving(t) ? t.lockMs : undefined;

function storeLoad(key: number, version: number, row?: Row): StoreLoad {
	return { key, version, part: typeof row?.part === 'string' ? row.part : undefined };
}

function storeWork(t: Trace, level: number): StoreWork {
	if (!saving(t)) return { level, operation: 'read' };
	if (t.statement?.verb === 'delete' || t.recordDeleted) return { level, operation: 'delete' };
	const operation = t.snapshot || t.statement?.verb === 'apply' ? 'copy' : 'write';
	return { level, operation, load: storeLoad(t.key, t.version, t.body ?? t.result) };
}

/** The pool a caller keeps to each database: a pooler's server pool, or one pool per application process. */
function callerPool(caller: Machine) {
	return isPooler(caller) ? caller.connections ?? defaultPooler : { pool: appPoolSize * caller.level, waitMs: appPoolWaitMs };
}

/**
 * A database, writable or read-only (a copy a trigger keeps). A query arrives on one of its caller's pooled connections, runs on
 * one core, and slows down when more connections are busy than the database serves at full speed.
 */
export class DatabaseStation implements Station {
	protected work = queryWork;
	protected stroke = storeWork;
	protected scan(t: Trace, db: Machine, table?: TableDef) {
		return scans(t, db, table) ? scanNote(t, table) : '';
	}

	admit(t: Trace, db: Machine, at: number, hop: Hop, k: Kernel, c: Capacity): Admission {
		const state = c.machine(db.id);
		const via = !db.storeModel && hop.via ? k.graph.machine(hop.via) : undefined;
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
		}
		const start = grant?.start ?? at;
		const table = tableOf(db, k.board);
		const cores = coresPerLevel * db.level;
		if (state.lanes?.length !== cores) setLanes(state, cores, at);
		c.window(db.id).ask(Math.floor(at / 1000));
		const efficiency = pool ? connectionEfficiency(c.activeConnections(db.id, start), db.level) : 1;
		const native = db.storeModel && table && !saving(t) && t.statement ? nativeRead(t, db, table, at, k) : undefined;
		if (native?.failure) return { failure: native.failure, wait: 0, outcome: 'refused' };
		const work = native ? listWork(native.examined) : queryWork(t, db, table);
		const slot = reserveService(state, start, serviceRate(db, c) * efficiency, c.patience(t, at), work);
		if (typeof slot === 'string') {
			if (grant) pool!.commit(grant, start);
			const full = queueFull(db, at, c);
			// The reason names the scan, so the customer's failure says what filled the queue.
			return !native && scans(t, db, table) ? { ...full, failure: full.failure + ' ' + scanNote(t, table) + '.' }
				: native ? { ...full, failure: full.failure + ' ' + native.operation + '.' } : full;
		}
		c.window(db.id).serve(Math.floor(slot.start / 1000), slot.end - slot.start, efficiency);
		// A write then waits for its row's lock, still holding its connection, keeps the lock for its transaction and commits.
		const hold = lockHold(t);
		const partition = table && db.storeModel === 'cassandra' ? [db.storeConfig?.partition ?? table.key, db.storeConfig?.bucket]
			.filter((name): name is string => !!name).map(field => {
				const condition = t.statement?.where?.find(c => c.field === field && c.op === '=');
				return condition && 'value' in condition ? condition.value : given(t, table, condition && 'from' in condition ? condition.from : field);
			}) : undefined;
		const lock = partition ? db.id + ':partition:' + JSON.stringify(partition) : db.id + ':' + t.key;
		const partitionHold = partition ? slot.end - slot.start : 0;
		const end = partition
			? k.locks.reserve(lock, slot.start, partitionHold, c.patience(t, at))
			: hold ? k.locks.reserve(lock, slot.end, hold, c.patience(t, at)) : slot.end;
		if (grant) pool!.commit(grant, end ?? c.patience(t, at));
		if (end === undefined)
			return { failure: db.label + ' timed out waiting for the row lock on ' + (t.op === 'view' ? 'video ' : 'key ') + t.key + '.', wait: c.patience(t, at) - at, outcome: 'timeout' };
		const granted = end === slot.end ? slot : { ...slot, end, waiting: slot.waiting + end - slot.end - (partition ? 0 : hold ?? 0) };
		const store = db.storeModel ? undefined : storeWork(t, db.level);
		// Take a read snapshot at pickup. Writes still commit at the end of their lock.
		const readyAt = store?.operation === 'read' && t.op !== 'view' && t.op !== 'count'
			? end - storeTransitMs(slot.start, end) : undefined;
		return { ...granted, waitsAt: grant && grant.start > at ? { node: via!.id, until: grant.start } : undefined, store, readyAt };
	}

	serve(t: Trace, db: Machine, at: number, hop: Hop, k: Kernel) {
		const answer = this.execute(t, db, at, k);
		if (answer && answer !== 'miss') {
			t.failure = answer.failure;
			t.outcome = 'refused';
		}
		k.path.reply(t, at, answer === 'miss', hop.replyAt);
	}

	/** Prepare the reply once, retaining its exact row through the outbound transfer. */
	protected execute(t: Trace, db: Machine, at: number, k: Kernel): 'miss' | { failure: string } | undefined {
		// A view increment or a batch of them commits a counter, not a record the workload reads back.
		if (t.op === 'count') k.views?.counted(t);
		if (t.op === 'view' || t.op === 'count') return;
		t.dataset = machineDataset(db, k.board);
		const table = tableOf(db, k.board), s = t.statement;
		if (s && table && s.table !== table.name) return { failure: db.label + ' holds no table named ' + s.table + '.' };
		// A database that holds a declared table answers statements: a Query that is not set asks it nothing.
		if (table && !s) return { failure: db.label + ' was sent no statement. Set what the Query asks.' };
		if (!db.storeModel && s?.access) return { failure: db.label + ' expects a SQL statement.' };
		if (db.storeModel && table && !saving(t)) {
			const result = nativeRead(t, db, table, at, k);
			if (result.failure) return { failure: result.failure };
			t.steps.at(-1)!.operation = result.operation;
			t.got = result.rows.length;
			t.results = result.rows.map(row => row.values);
			t.result = result.rows[0]?.values;
			t.version = result.rows[0]?.version ?? 0;
			return result.rows.length ? undefined : 'miss';
		}
		delete t.results;
		if (scans(t, db, table)) t.steps.at(-1)!.operation = scanNote(t, table);
		if (table && !saving(t)) {
			const fields = new Set(schemaFields(table, db.storeConfig));
			const unknown = conditionsOf(t, table).find(c => !fields.has(c.field));
			if (unknown) return { failure: 'Unknown column ' + unknown.field + '.' };
		}
		let record: StoredRecord | undefined;
		if (saving(t)) {
			if (db.kind !== 'primary') return { failure: 'Former writer fenced before commit.' };
			// A read-only database takes only rows saved elsewhere, which arrive with their version.
			const copied = !!t.snapshot || (s?.verb === 'apply' && !!t.version);
			if (db.readOnly && !copied) return { failure: db.label + ' is read-only.' };
			if (t.snapshot) {
				// A snapshot brings every row of a table saved elsewhere: each lands unless a newer one is already here.
				const mapped: [number, StoredRecord][] = [];
				for (const key in t.snapshot) {
					const source = t.snapshot[key];
					const values = table && source.values && !source.deleted ? mapWrite(db, table, source.values, Number(key)) : source.values;
					if (typeof values === 'string') return { failure: values };
					mapped.push([Number(key), { ...source, values }]);
				}
				for (const [key, saved] of mapped) {
					const address = table && saved.values && !saved.deleted ? writeAddress(db, table, key, saved.values, k.board, k.records) : key;
					this.land(db, address, saved, t, at, k);
				}
				t.committed = true;
				return;
			}
			// A save writes the row the tray carries: the customer's, or one a store answered with.
			const payload = t.body ?? t.result;
			if (db.storeModel && table && s?.verb !== 'delete' && !payload) return { failure: 'This write has no row.' };
			const values = table && payload && s?.verb !== 'delete' ? mapWrite(db, table, payload, t.key) : payload;
			if (typeof values === 'string') return { failure: values };
			const visibleAt = asyncAccess(db) ? visibilityAt(db, at) : undefined;
			const rowId = table && values?.[table.key];
			const id = typeof rowId === 'number' ? rowId : t.key;
			const key = table && values && s?.verb !== 'delete' ? writeAddress(db, table, id, values, k.board, k.records) : id;
			const deleted = s?.verb === 'delete' || t.recordDeleted;
			// An `apply` brings a row saved elsewhere, with its version: it lands unless a newer one is already here.
			if (s?.verb === 'apply' && t.version) {
				this.land(db, key, { version: t.version, ...(deleted ? { deleted: true } : values ? { values } : {}) }, t, at, k);
				record = k.records.read(db, key);
			} else {
				record = k.records.write(db.id, key, at, values, deleted, visibleAt);
				raiseChange(k, db, { source: db.id, table: db.table, key, record, depth: t.depth ?? 0 }, at);
			}
			t.committed = true;
			t.result = deleted ? undefined : record?.values;
			t.steps.at(-1)!.operation = deleted ? 'Delete row' : 'Saved ' + Object.keys(t.result ?? {}).join(', ');
		} else record = k.records.read(db, t.key);
		if (!record) return { failure: db.label + ' holds no rows.' };
		// A deleted row is not there to read: the select misses it.
		if (record.deleted && !saving(t)) return 'miss';
		t.version = record.version;
		// A list read brings back every row of the page; a keyed read brings one.
		t.got = t.list ? t.rows ?? 1 : 1;
		if (table && !saving(t)) {
			const where = s ? conditionsOf(t, table) : none;
			if (where.length) {
				// A select by conditions answers with the rows that pass all of them, up to its limit.
				for (const c of where) if ('from' in c && given(t, table, c.from) === undefined)
					return { failure: 'The request gives no value for ' + c.from + '.' };
				const found = this.matching(db, table, where, t, s?.limit, k);
				t.got = found.count;
				t.result = found.first;
			} else {
				t.result = databaseRow(db, table, t.key, k.board, k.records)?.values;
				if (!t.result) return 'miss';
			}
			record = { ...record, ...(t.result ? { values: t.result } : {}) };
		}
		if (t.got > 1) record = { ...record, rows: t.got };
		if (t.kind === 'author' && k.board.authorPrimary && t.expectedDataset && t.expectedDataset !== t.dataset)
			return { failure: 'Connected writer belongs to another dataset.' };
		if (!db.storeModel && !saving(t) && t.got > 0) {
			const key = table && t.result?.[table.key];
			k.traffic?.storeResult(t.id, storeLoad(typeof key === 'number' ? key : t.key, t.version, t.result));
		}
	}

	/** Stores a row saved elsewhere unless `db` holds a newer one, and reports it when it lands. */
	private land(db: Machine, key: number, record: StoredRecord, t: Pick<Trace, 'depth'>, at: number, k: Kernel) {
		if (k.records.put(db.id, key, record, at, asyncAccess(db) ? visibilityAt(db, at) : undefined, db.emptyStore))
			raiseChange(k, db, { source: db.id, table: db.table, key, record, depth: t.depth ?? 0 }, at);
	}

	/** The rows of `db` that pass every condition of `where` for request `t`, up to `limit`: how many, and the first. */
	private matching(db: Machine, table: TableDef, where: readonly Condition[], t: Trace, limit: number | undefined, k: Kernel) {
		let count = 0, first: Row | undefined, row: Row = {};
		const fields = (field: string) => row[field], request = (field: string) => given(t, table, field);
		for (const key of rowKeys(db, table, k.records)) {
			if (limit && count >= limit) break;
			const entry = databaseRow(db, table, key, k.board, k.records);
			if (!entry) continue;
			row = entry.values;
			if (!where.every(c => holds(c, fields, request))) continue;
			first ??= row;
			count++;
		}
		return { count, first };
	}
}
