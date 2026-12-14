import { attributes, columnCount, history, supplierNames } from './storage-data';
import { RowIndex } from '../game/resources/rows';
import { Relationships as Graph, writeBatch } from '../game/resources/storage-access';

export class Relationships extends Graph {
	override query(start: string, hops: number, mode: string, cap = Infinity) {
		return super.query(start, hops, mode === 'SQL scan' ? 'scan' : mode === 'SQL index' ? 'index' : 'adjacency', cap);
	}
}
type EventRow = { id: number; user: number; month: string; time: number };
export function historyRead(group: string, ordered: boolean, size: number) {
	const order = [{ field: 'time', descending: true }, { field: 'id' }] as const;
	const field = group === 'Event' ? 'id' : group === 'User' ? 'user' : 'month';
	const index = new RowIndex<EventRow>({
		id: 'id',
		group: field,
		order: ordered ? order : [{ field: 'id' }],
		buckets: 1,
	});
	const buckets = new Map<string | number, number>();
	for (let i = 0; i < size * history.users; i++) {
		const user = i % history.users,
			time = Math.floor(i / history.users),
			month = user + '/' + Math.floor(time / history.days);
		const row = { id: size * history.users - i, user, month, time };
		index.add(row);
		buckets.set(row[field], (buckets.get(row[field]) ?? 0) + 1);
	}
	let rows = 0,
		visits = 0;
	const found: number[] = [];
	for (let month = Math.floor((size - 1) / history.days); month >= 0; month--) {
		const query = index.read({
			field: field === 'month' ? 'month' : 'user',
			value: field === 'month' ? history.reader + '/' + month : history.reader,
			order,
			limit: history.limit - found.length,
		});
		rows += query.rows;
		visits += field === 'id' ? size * history.users : 1;
		found.push(...query.found.map((r) => r.time));
		if (found.length >= history.limit || field !== 'month') break;
	}
	return { rows, visits, largest: Math.max(...buckets.values()), found };
}
export function productRead(
	layout: string,
	kind: string,
	reference: boolean,
	input?: Record<string, string | number>,
) {
	const record = attributes[kind];
	const saved = layout === 'Book columns' && kind !== 'book' ? {} : (input ?? record);
	const valid = Object.keys(record).every((key) => typeof saved[key] === typeof record[key]);
	const rows = 1 + Number(layout === 'Category tables') + Number(reference);
	return { valid, rows, fields: layout === 'Nullable columns' ? columnCount : Object.keys(saved).length };
}

/** Count the writes needed before every product resolves the corrected name. */
export function supplierUpdate(count: number, reference: boolean) {
	const supplier = { name: supplierNames.initial };
	const products = Array.from({ length: count }, () => (reference ? supplier : { ...supplier }));
	supplier.name = supplierNames.corrected;
	let writes = 1;
	for (const row of products) {
		if (row.name === supplier.name) continue;
		row.name = supplier.name;
		writes++;
	}
	return writes;
}

/** A fault after the first write discards staged changes. Independent writes are already visible. */
export function checkout(transaction: boolean, interrupted: boolean) {
	const result = writeBatch(['placed', 'reserved'], transaction, interrupted ? 1 : 2);
	return { placed: result.committed.includes('placed'), reserved: result.committed.includes('reserved'), steps: result.steps };
}
