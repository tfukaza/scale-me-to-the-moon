import type { Board, Machine } from '../service/topology';
import { allowedColumns, type TableDef } from './statement';
import type { Row, Value } from './rows';

export type StoreModel = 'mongodb' | 'dynamodb' | 'cassandra' | 'neo4j' | 'elasticsearch';
export type StoreAccess = 'get' | 'query' | 'scan' | 'index' | 'search' | 'traverse';
export interface StoreConfig {
	readonly columns?: readonly string[];
	readonly required?: readonly string[];
	readonly partition?: string;
	readonly bucket?: string;
	readonly sort?: string;
	readonly descending?: boolean;
	readonly secondary?: string;
	readonly mapping?: Readonly<Record<string, 'text' | 'keyword'>>;
	readonly label?: string;
	readonly targetLabel?: string;
	readonly relationship?: string;
	readonly depth?: 1 | 2;
}

export const tableOf = (db: Machine, board: Board) => board.tables?.find(table => table.name === db.table);
export const fieldNames = (table: TableDef) => [table.key, ...(table.owner ? [table.owner] : []), ...table.columns.map(c => c.name)];
export const schemaFields = (table: TableDef, config?: StoreConfig) => [...fieldNames(table), ...(config?.columns ?? [])];
export const fieldType = (table: TableDef, name: string) => {
	if (name === table.key || name === table.owner) return 'number';
	const def = table.columns.find(c => c.name === name) ?? allowedColumns.find(c => c.name === name);
	return def?.range ? 'number' : typeof def?.values?.[0];
};
export function primaryFields(db: Machine, table: TableDef) {
	const cfg = db.storeConfig;
	return [cfg?.partition ?? table.key, cfg?.bucket, cfg?.sort].filter((field): field is string => !!field);
}
export const asyncAccess = (db: Machine) => db.storeModel === 'elasticsearch' || (db.storeModel === 'dynamodb' && !!db.storeConfig?.secondary);
export const visibilityAt = (db: Machine, at: number) =>
	db.storeModel === 'elasticsearch' ? (Math.floor(at / 1000) + 1) * 1000 : (Math.floor(at / 100) + 2) * 100;

export const storeTitle: Record<StoreModel, string> = {
	mongodb: 'Collection', dynamodb: 'Key schema', cassandra: 'Table layout', neo4j: 'Graph', elasticsearch: 'Mapping',
};
export const accessOptions: Record<StoreModel, readonly StoreAccess[]> = {
	mongodb: ['get', 'query'], dynamodb: ['get', 'query', 'scan', 'index'], cassandra: ['query'], neo4j: ['get', 'traverse'],
	elasticsearch: ['get', 'search'],
};
export const accessLabel: Record<StoreAccess, string> = {
	get: 'Get by key', query: 'Query', scan: 'Scan', index: 'Query secondary index', search: 'Search', traverse: 'Follow relationships',
};

export function mapWrite(db: Machine, table: TableDef, payload: Row, key: number): Row | string {
	const cfg = db.storeConfig;
	const flexible = db.storeModel && db.storeModel !== 'cassandra';
	const fields = flexible
		? new Set([...fieldNames(table), ...allowedColumns.map(c => c.name)])
		: new Set(schemaFields(table, cfg));
	const values: Row = { [table.key]: key };
	for (const [field, value] of Object.entries(payload)) if (fields.has(field)) values[field] = value;
	if (typeof values[table.key] !== 'number') return table.key + ' needs a number value.';
	if (db.storeModel === 'mongodb') for (const field of cfg?.columns ?? []) {
		if (values[field] !== undefined && typeof values[field] !== fieldType(table, field))
			return field + ' needs a ' + fieldType(table, field) + ' value.';
	}
	const relationship = db.storeModel === 'neo4j' && [values.from, values.to, values.relation].some(value => value !== undefined);
	const required = db.storeModel === 'dynamodb' || db.storeModel === 'cassandra'
		? primaryFields(db, table) : relationship ? ['from', 'to', 'relation'] : cfg?.required ?? [];
	for (const field of required) {
		if (!field) continue;
		if (values[field] === undefined) return 'Write needs ' + field + '.';
		const type = fieldType(table, field);
		if (type !== 'undefined' && typeof values[field] !== type) return field + ' needs a ' + type + ' value.';
	}
	return values;
}

export function compareValues(a: Value | undefined, b: Value | undefined) {
	if (typeof a === 'number' && typeof b === 'number') return a - b;
	return String(a ?? '').localeCompare(String(b ?? ''));
}
