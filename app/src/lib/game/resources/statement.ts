// What a Call asks a database, and the table a database holds. A statement is plain data set on a module; a table
// is plain data a level declares. Rows are real: a database stores the values a customer saved and returns them.
import type { Row, Value } from './rows';

/** `select` reads rows, `insert` saves the row the request carries, `apply` saves a row unless a newer one is there. */
export type Verb = 'select' | 'insert' | 'apply';

export interface Statement {
	readonly verb: Verb;
	readonly table: string;
	/** The column a select finds its rows by. Unset, the table's key. */
	readonly where?: string;
	/** The most rows a select returns. Unset, every match. */
	readonly limit?: number;
}

export interface ColumnDef {
	readonly name: string;
	/** The values a row may hold in this column: a list to pick from, or a whole number from `range`. */
	readonly values?: readonly Value[];
	readonly range?: readonly [number, number];
}

/**
 * One table. Its rows are numbered from 0 to `rows - 1` by `key`, and every one exists from the start with values
 * that follow from its number, so a copy of the table anywhere starts out the same. `owner` names the column that
 * holds the customer a row belongs to.
 */
export interface TableDef {
	readonly name: string;
	readonly key: string;
	readonly owner?: string;
	readonly columns: readonly ColumnDef[];
	readonly rows: number;
}

/** The customers of a floor: `count` people, each with `slots` rows of their own in every table that has an owner. */
export interface Population {
	readonly count: number;
	readonly slots: number;
}

/** The customer who owns row `key`. */
export const rowOwner = (population: Population, key: number) => Math.floor(key / population.slots);

function mix(key: number, salt: number) {
	let h = Math.imul(key + 1, 2654435761) ^ Math.imul(salt + 1, 2246822519);
	h = Math.imul(h ^ (h >>> 15), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pick(column: ColumnDef, share: number): Value {
	if (column.values?.length) return column.values[Math.min(column.values.length - 1, Math.floor(share * column.values.length))];
	const [low, high] = column.range ?? [0, 0];
	return low + Math.min(high - low, Math.floor(share * (high - low + 1)));
}

function fill(table: TableDef, key: number, population: Population | undefined, share: (column: number) => number): Row {
	const row: Row = { [table.key]: key };
	if (table.owner && population) row[table.owner] = rowOwner(population, key);
	table.columns.forEach((column, i) => {
		if (column.name !== table.key && column.name !== table.owner) row[column.name] = pick(column, share(i));
	});
	return row;
}

/** The row `key` of `table` before anyone has saved over it. */
export function seedRow(table: TableDef, key: number, population?: Population): Row {
	return fill(table, key, population, i => mix(key, i));
}

/** A row for `key` with values a customer chose, each column from the next of `draw`. */
export function drawRow(table: TableDef, key: number, population: Population | undefined, draw: () => number): Row {
	return fill(table, key, population, draw);
}

export function sameRow(a: Row, b: Row) {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	for (const key of keys) if (a[key] !== b[key]) return false;
	return true;
}

/** The statement as the player reads it. */
export function sqlOf(s: Statement, key = 'id') {
	if (s.verb === 'insert') return 'INSERT INTO ' + s.table;
	if (s.verb === 'apply') return 'UPSERT INTO ' + s.table + ' IF NEWER';
	const column = s.where ?? key;
	return 'SELECT * FROM ' + s.table + ' WHERE ' + column + ' = :' + column + (s.limit ? ' LIMIT ' + s.limit : '');
}
