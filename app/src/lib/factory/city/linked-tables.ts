import type { Call } from '../../game/resources/module-grid';
import { lookupSet, projectRow, rowPageLimit } from '../../game/resources/row-binding';
import { indexWriteMs, rowReadBaseMs, rowScanMs, RowStore, rowWriteMs, type Order, type Row, type Value } from '../../game/resources/rows';
import type { Transit } from './network';

export interface RowTrain {
	readonly wire: Transit[];
	readonly rows: readonly (Row | null)[];
	readonly at: number;
	next: number;
	flights: { id: number; due: number; row: Row | null }[];
	received: Row[];
	failed?: boolean;
}

export interface LinkedIndex {
	readonly group: string;
	readonly order: readonly Order<Row>[];
}

export interface LinkedTable {
	readonly id: string;
	readonly title: string;
	readonly primary: string;
	readonly columns: readonly string[];
	readonly rows: readonly Row[];
	/** The columns a full replacement may store. Omit to keep the table read-only. */
	readonly storable?: Readonly<Record<string, 'string' | 'number' | 'boolean'>>;
	readonly optionalColumns?: readonly string[];
	readonly index?: LinkedIndex;
}

export interface LinkedSchema {
	readonly root: LinkedTable;
	readonly related: LinkedTable;
	readonly ticketFields: readonly string[];
	readonly reference: string;
	readonly optional?: boolean;
	readonly pageOrder?: readonly Order<Row>[];
	/** Maps related fields to columns inside the root row. The mapped primary
	 * key distinguishes a saved component from an empty optional slot. */
	readonly embedded?: Readonly<Record<string, string>>;
}

export interface RecordMutation {
	readonly target: 'root' | 'related';
	readonly retention?: 'as-submitted' | 'follow';
	readonly component?: Row;
}

export interface RecordRequest {
	readonly address: Row;
	readonly root: readonly string[];
	readonly related: readonly string[];
	readonly take?: number;
}

export interface RecordItem {
	readonly root: Row;
	readonly related?: Row | null;
}
export type RecordReply = RecordItem | { readonly items: readonly RecordItem[] };

export interface RecordOffer {
	readonly request: RecordRequest;
	readonly expected: RecordReply;
}

export interface LinkedRead {
	readonly offer: RecordOffer;
	rows: Partial<Record<'root' | 'related', Row>>;
	last?: Row;
	returning?: Row;
	page?: Row[];
	relatedRows?: Row[];
	nextKey?: number;
	reply?: RecordReply;
}

export function canIndex(data: LinkedTable): data is LinkedTable & { readonly index: LinkedIndex } {
	const { index } = data;
	const available = (field: string) => data.columns.includes(field) &&
		(!data.storable || Object.hasOwn(data.storable, field)) && !data.optionalColumns?.includes(field);
	return !!index && index.group !== data.primary && available(index.group) &&
		index.order.every(item => available(item.field));
}

/** Build the installed index from the same durable rows on a fresh run or
 * restore. Never write into the authored table or a saved request. */
export function openLinkedTable(data: LinkedTable, rows = data.rows, indexed = false) {
	const lookup = indexed && canIndex(data) ? { ...data.index, buckets: 1 as const } : undefined;
	const table = RowStore.keyed<Row>(data.primary, lookup, 1);
	for (const row of rows) table.seed({ ...row });
	return table;
}

export function validateLinkedWrite(table: LinkedTable, row: Row): string | undefined {
	const { storable, title, primary } = table;
	if (!storable) return title + ' is read-only.';
	if (!row || typeof row !== 'object' || Array.isArray(row)) return title + ' needs a complete row.';
	if (!Object.hasOwn(storable, primary) || !Object.hasOwn(row, primary))
		return title + ' needs a primary key in ' + primary + '.';
	for (const field of Object.keys(row)) {
		if (!Object.hasOwn(storable, field) || !table.columns.includes(field))
			return title + ' cannot store ' + field + '.';
		const value = row[field];
		if (typeof value !== storable[field] || (typeof value === 'number' && !Number.isFinite(value)))
			return title + ' needs a ' + storable[field] + ' value in ' + field + '.';
	}
	for (const field of Object.keys(storable))
		if (!Object.hasOwn(row, field) && !table.optionalColumns?.includes(field))
			return title + ' needs a value in ' + field + '.';
}

export function linkedWriteMs(store: RowStore<Row>) {
	return rowWriteMs + (store.secondary ? indexWriteMs : 0);
}

/** A fitted Call can store the submitted component in the same row. Each
 * stored slot has one representation and a copy retains the submitted key. */
export function bindLinkedWrite(schema: LinkedSchema, side: 'root' | 'related', row: Row,
	mutation?: RecordMutation, copy?: boolean): Row | string {
	const table = schema[side];
	if (side === 'related' || !schema.embedded) return row;
	const { embedded, reference } = schema;
	if (Object.values(embedded).some(column => Object.hasOwn(row, column)))
		return table.title + ' takes component fields from the submitted component.';
	if (!copy || !Object.hasOwn(row, reference)) return row;
	const component = mutation?.component;
	if (!component || component[schema.related.primary] !== row[reference])
		return table.title + ' needs a component with the submitted reference key.';
	const issue = validateLinkedWrite(schema.related, component);
	if (issue) return issue;
	const saved = { ...row };
	delete saved[reference];
	for (const [field, column] of Object.entries(embedded))
		if (Object.hasOwn(component, field)) saved[column] = component[field];
	return saved;
}

/** Called at commit, after the disk work. Omitted optional fields disappear
 * on replacement. A refused row leaves both lookups untouched. */
export function upsertLinkedRow(table: LinkedTable, store: RowStore<Row>, row: Row): string | undefined {
	const issue = validateLinkedWrite(table, row);
	if (issue) return issue;
	if (store.primary.def.id !== table.primary) return 'The table uses a different primary key.';
	store.replace({ ...row });
}

/** One SQL call. A single lookup stops at a second match to detect ambiguity.
 * A page uses the actual sort order, and a batch probes each distinct key. */
export function planLinkedRead(store: RowStore<Row>, key: NonNullable<Call['lookup']>,
	take?: number, order?: readonly Order<Row>[], nextKey = 0) {
	if (key.keys && key.mode === 'batch') {
		if (!key.keys.length) return;
		const set = lookupSet(store, key.field, key.keys);
		return { ...set, workMs: rowReadBaseMs + rowScanMs * set.examined };
	}
	const value = key.keys ? key.keys[nextKey] : key.value;
	if (value === undefined) return;
	if (key.page) {
		if (!order || take === undefined || !Number.isInteger(take) || take < 1 || take > rowPageLimit) return;
	} else {
		order = [];
		take = key.keys ? Infinity : 2;
	}
	const plan = store.read({ field: key.field, value, order, limit: take });
	let workMs = 0;
	for (const units of plan.work) workMs += units;
	return { found: plan.found, examined: plan.rows, workMs };
}

export function hasEmbeddedComponent(schema: LinkedSchema, root?: Row) {
	const key = schema.embedded?.[schema.related.primary];
	return key !== undefined && root !== undefined && Object.hasOwn(root, key);
}

export function packLinkedRows(schema: LinkedSchema, request: RecordRequest, root?: Row, related?: Row): RecordItem | undefined {
	if (!root) return;
	const packed = projectRow(root, request.root);
	if (!request.related.length) return { root: packed };
	const columns = schema.embedded;
	if (columns && hasEmbeddedComponent(schema, root)) {
		const snapshot: Row = {};
		for (const field of request.related) {
			const column = columns[field];
			if (column && Object.hasOwn(root, column)) snapshot[field] = root[column];
		}
		return { root: packed, related: snapshot };
	}
	if (related) return { root: packed, related: projectRow(related, request.related) };
	if (schema.optional && !Object.hasOwn(root, schema.reference)) return { root: packed, related: null };
}

/** Reassemble in Plans' order. A normalized key can populate several
 * positions, and a present reference without a match leaves the page incomplete. */
export function packLinkedPage(schema: LinkedSchema, request: RecordRequest, page: readonly Row[], related: readonly Row[]) {
	const byKey = new Map(related.map(row => [row[schema.related.primary], row]));
	const items: RecordItem[] = [];
	for (const root of page) {
		const key = root[schema.reference];
		const item = packLinkedRows(schema, request, root, byKey.get(key));
		if (!item) return;
		items.push(item);
	}
	return { items };
}

function sameFields(actual: Row | null | undefined, expected: Row | null | undefined) {
	if (!actual || !expected) return actual === expected;
	const fields = Object.keys(expected);
	return fields.length === Object.keys(actual).length && fields.every(field => actual[field] === expected[field]);
}

export function exactLinkedReply(actual: RecordReply | undefined, expected: RecordReply) {
	if (!actual) return false;
	if ('items' in expected)
		return 'items' in actual && expected.items.length === actual.items.length &&
			expected.items.every((item, index) => sameItem(actual.items[index], item));
	return !('items' in actual) && sameItem(actual, expected);
}

function sameItem(actual: RecordItem, expected: RecordItem) {
	return sameFields(actual.root, expected.root) && sameFields(actual.related, expected.related);
}
