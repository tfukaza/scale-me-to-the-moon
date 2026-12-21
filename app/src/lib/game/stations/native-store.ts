import type { Kernel } from '../engine/kernel';
import { compareValues, accessOptions, type StoreAccess } from '../resources/store-model';
import { holds, type Condition, type TableDef } from '../resources/statement';
import type { Row, Value } from '../resources/rows';
import { databaseRow, rowKeys } from '../service/store-reading';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';

const words = (value: Value | undefined) => String(value ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const given = (t: Trace, table: TableDef, field: string) =>
	field === table.key ? t.key : field === table.owner ? t.user : t.queryValues?.[field] ?? t.body?.[field] ?? t.result?.[field];

export function nativeRead(t: Trace, db: Machine, table: TableDef, at: number, k: Kernel) {
	const model = db.storeModel!;
	const cfg = db.storeConfig;
	const where = t.statement?.where ?? [];
	const access: StoreAccess = t.statement?.access ?? (where.length || model === 'cassandra' ? 'query' : 'get');
	const fail = (failure: string) => ({ failure, examined: 1, rows: [] as { values: Row; version: number }[], operation: '' });
	if (!accessOptions[model].includes(access)) return fail(db.label + ' does not support ' + access + '.');
	const request = (field: string) => given(t, table, field);
	const equal = (field: string): Condition | undefined => where.find(c => c.field === field && c.op === '=');
	const partition = cfg?.partition ?? table.key;
	const keyFields = model === 'cassandra' ? [partition, cfg?.bucket].filter((f): f is string => !!f) : [partition];
	const index = access === 'index' ? cfg?.secondary : undefined;
	if (access === 'index' && (!index || !equal(index))) return fail('The secondary index needs an equality on its key.');
	if (access === 'query' && (model === 'cassandra' || model === 'dynamodb') && keyFields.some(f => !equal(f)))
		return fail('Supply an equality for each partition key field.');
	if (where.some(c => 'from' in c && request(c.from) === undefined)) return fail('The request is missing a query value.');
	if (access === 'get' && (model !== 'dynamodb' || (partition === table.key && !cfg?.sort)) && !where.length) {
		const row = databaseRow(db, table, t.key, k.board, k.records);
		return { examined: 1, rows: row ? [row] : [], operation: 'Get by key', failure: undefined };
	}
	const matches = (row: Row, c: Condition) => holds(c, field => row[field], request);
	if (access === 'query' && model === 'cassandra' && where.some(c => !keyFields.includes(c.field) && c.field !== cfg?.sort))
		return fail('A partition read can filter on its clustering field.');
	const search = where[0];
	const mapping = search && cfg?.mapping?.[search.field];
	if (access === 'search' && (where.length !== 1 || !search || !mapping || search.op !== '=')) return fail('Search needs an equality on a mapped field.');
	const sort = access === 'index' ? undefined : cfg?.sort;
	const range = model === 'cassandra' && sort ? where.filter(c => c.field === sort) : [];
	const limit = t.statement?.limit;
	const fullKey = access === 'get' && model === 'dynamodb' ? [partition, sort].filter((f): f is string => !!f) : [];
	if (fullKey.length && where.some(c => !fullKey.includes(c.field) || c.op !== '='))
		return fail('Get by key accepts equality on primary key fields.');
	if (fullKey.some(field => request(field) === undefined && !equal(field))) return fail('Get by key needs the full primary key.');
	const sought = index ? [index] : fullKey.length ? fullKey : access === 'query' && (model === 'cassandra' || model === 'dynamodb') ? keyFields : [];
	const keys = rowKeys(db, table, k.records);
	const rows: { values: Row; version: number }[] = [];
	let examined = 0;
	const graph = new Map<Value, Value[]>();
	const nodes = new Map<Value, { values: Row; version: number }>();
	for (const key of keys) {
		const row = databaseRow(db, table, key, k.board, k.records, access === 'index' || access === 'search' ? at : undefined);
		if (!row) continue;
		if (sought.some(field => {
			const condition = equal(field);
			return condition ? !matches(row.values, condition) : row.values[field] !== request(field);
		})) continue;
		if (access === 'traverse') {
			const { from, to, relation } = row.values;
			if (from === undefined || to === undefined) nodes.set(row.values[table.key], row);
			else if (relation === (cfg?.relationship ?? 'USES')) {
				const links = graph.get(from) ?? [];
				links.push(to);
				graph.set(from, links);
			}
			continue;
		}
		if (range.some(c => !matches(row.values, c))) continue;
		const indexed = access === 'query' && where.some(c => c.op === '=' && db.indexes?.includes(c.field));
		examined++;
		if (access === 'search' && search && mapping === 'text') {
			const terms = words('from' in search ? request(search.from) : search.value);
			const document = new Set(words(row.values[search.field]));
			if (terms.length && terms.every(term => document.has(term))) rows.push(row);
		} else if (where.every(c => matches(row.values, c))) rows.push(row);
		if (!sort && limit && rows.length >= limit && (indexed || access === 'search' || access === 'index')) break;
	}
	if (access === 'traverse') {
		const anchored = !where.length || where.some(c => c.op === '=' && (c.field === table.key || db.indexes?.includes(c.field)));
		examined += anchored ? 1 : nodes.size;
		const start = [...nodes.values()].find(row => (!cfg?.label || row.values.label === cfg.label)
			&& (where.length ? where.every(c => matches(row.values, c)) : row.values[table.key] === t.key));
		const origin = start?.values[table.key];
		let edge = origin === undefined ? [] : [origin];
		const seen = new Set(edge);
		for (let depth = 0; depth < (cfg?.depth ?? 1); depth++) {
			const next: Value[] = [];
			for (const source of edge) for (const target of graph.get(source) ?? []) {
				examined++;
				if (seen.has(target)) continue;
				seen.add(target); next.push(target);
				const row = nodes.get(target);
				if (row && (!cfg?.targetLabel || row.values.label === cfg.targetLabel)) rows.push(row);
			}
			edge = next;
		}
	}
	if ((model === 'mongodb' && where.some(c => c.op === '=' && db.indexes?.includes(c.field))) || access === 'search')
		examined = rows.length;
	if (sort) rows.sort((a, b) => compareValues(a.values[sort], b.values[sort]) * (cfg?.descending ? -1 : 1));
	rows.length = Math.min(rows.length, fullKey.length ? 1 : t.statement?.limit ?? rows.length);
	return { examined: Math.max(1, examined), rows, operation: access + ' · ' + examined + ' examined', failure: undefined };
}
