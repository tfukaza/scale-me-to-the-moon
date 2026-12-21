import { primaryFields } from '../resources/store-model';
import { seedRow, type TableDef } from '../resources/statement';
import type { Row } from '../resources/rows';
import type { Records } from './records';
import type { Board, Machine } from './topology';

export type GraphView = 'all' | 'nodes' | 'relationships';

export interface DataEntry {
	readonly key: string;
	readonly address?: number;
	readonly partition?: string;
	readonly values?: Row;
	readonly version: number;
	readonly visibleVersion?: number;
	readonly expiresIn?: number;
}
export const dataPageSize = 25;

export function* rowKeys(db: Machine, table: TableDef | undefined, records: Records) {
	const count = db.emptyStore ? 0 : table?.rows ?? 0;
	for (let key = 0; key < count; key++) yield key;
	for (const key of records.keys(db.id)) if (key < 0 || key >= count) yield key;
}

export function databaseRow(db: Machine, table: TableDef, key: number, board: Board, records: Records, at?: number) {
	const record = records.peek(db.id, key, at);
	if (record?.deleted || (!record && (db.emptyStore || key < 0 || key >= table.rows))) return;
	return { values: record?.values ?? seedRow(table, key, board.users), version: record?.version ?? 1 };
}

/** The address of a native key tuple. The request's ID stays with the request and its payload. */
export function writeAddress(db: Machine, table: TableDef, id: number, values: Row, board: Board, records: Records) {
	if (db.storeModel !== 'dynamodb' && db.storeModel !== 'cassandra') return id;
	const fields = primaryFields(db, table);
	if (fields.length === 1 && fields[0] === table.key) return id;
	let next = Math.max(id, table.rows);
	for (const key of rowKeys(db, table, records)) {
		const entry = databaseRow(db, table, key, board, records);
		if (entry && fields.every(field => entry.values[field] === values[field])) return key;
		next = Math.max(next, key + 1);
	}
	return !records.peek(db.id, id) && (db.emptyStore || id >= table.rows) ? id : next;
}
