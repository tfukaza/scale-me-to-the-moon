// What a Query asks a database, and the table a database holds. A statement is plain data set on a module; a table
// is plain data a level declares. Rows are real: a database stores the values a customer saved and returns them.
import type { Row, Value } from './rows';

/**
 * `select` reads rows, `insert` saves the row the request carries, `apply` saves it unless a newer one is there, and
 * `delete` removes the request's row.
 */
export type Verb = 'select' | 'insert' | 'apply' | 'delete';

/** How a condition compares a row's value with the one it is given. */
export type Op = '=' | '≠' | '<' | '>' | '≤' | '≥';
export const ops: readonly Op[] = ['=', '≠', '<', '>', '≤', '≥'];

/**
 * One test of a row or a request: its `field` compared by `op` with a fixed `value`, or with the request's own value
 * for field `from` (the customer it is for, the row it carries, its id). A Query's WHERE and a Router's rules are lists
 * of these, read by the one evaluator `holds`.
 */
export type Condition =
	| { readonly field: string; readonly op: Op; readonly value: Value }
	| { readonly field: string; readonly op: Op; readonly from: string };

/** The value a request gives for one of its fields, or undefined when it gives none. */
export type RequestValues = (field: string) => Value | undefined;

/** Whether `fields` (a row, or a request's own values) passes `condition`. A field with no value passes nothing. */
export function holds(condition: Condition, fields: RequestValues, request: RequestValues): boolean {
	const left = fields(condition.field), right = 'from' in condition ? request(condition.from) : condition.value;
	if (left === undefined || right === undefined) return false;
	const order = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
	switch (condition.op) {
		case '=': return left === right;
		case '≠': return left !== right;
		case '<': return order < 0;
		case '>': return order > 0;
		case '≤': return order <= 0;
		case '≥': return order >= 0;
	}
}

/** A condition as the player reads it, the request's own values written as `:field`. */
export const conditionText = (c: Condition) => c.field + ' ' + c.op + ' ' + ('from' in c ? ':' + c.from : typeof c.value === 'string' ? "'" + c.value + "'" : String(c.value));

export interface Statement {
	readonly verb: Verb;
	readonly table: string;
	/** The rows a select returns: those that pass every condition. Unset or empty, the request's own row, by the table's key. */
	readonly where?: readonly Condition[];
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
	if (s.verb === 'delete') return 'DELETE FROM ' + s.table + ' WHERE ' + key + ' = :' + key;
	const where = s.where?.length ? s.where.map(conditionText).join(' AND ') : key + ' = :' + key;
	return 'SELECT * FROM ' + s.table + ' WHERE ' + where + (s.limit ? ' LIMIT ' + s.limit : '');
}
