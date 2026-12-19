import type { Row, RowStore, Value } from './rows';

export interface RowBinding {
	readonly field: string;
	readonly from: 'ticket' | 'row';
	readonly key: string;
	readonly mode?: 'batch';
}

export const rowPageLimit = 8;
/** The packing stroke has to collect and stamp the supplied keys. */
export const keyCollectionMs = (rows: number) => 8 + 2 * rows;

/** Only the selected source can supply a query key. Missing fields leave
 * the lift empty, while zero and false remain valid keys. */
export function boundKey(binding: RowBinding, ticket: Row, previous?: Row): Value | undefined {
	const source = binding.from === 'row' ? previous : binding.from === 'ticket' ? ticket : undefined;
	return source && Object.hasOwn(source, binding.key) ? source[binding.key] : undefined;
}

export function lookupOne(store: RowStore<Row>, field: string, value: Value) {
	const plan = store.read({ field, value, order: [], limit: 2 });
	return {
		row: plan.found.length === 1 ? plan.found[0] : undefined,
		matches: plan.found.length,
		examined: plan.rows,
	};
}

/** A single set predicate. An unindexed column is scanned once, even
 * when there are multiple search values. Results have no key-list order. */
export function lookupSet(store: RowStore<Row>, field: string, keys: readonly Value[]) {
	const values = new Set(keys);
	if (field === store.primary.def.id) {
		return { found: store.primary.getMany(values), examined: values.size };
	}
	if (field === store.secondary?.def.group) {
		const found: Row[] = [];
		let examined = 0;
		for (const value of values) {
			const plan = store.read({ field, value, order: [], limit: Infinity });
			for (const row of plan.found) found.push(row);
			examined += plan.rows;
		}
		return { found, examined };
	}
	const plan = store.read({ order: [], limit: Infinity });
	return { found: plan.found.filter(row => values.has(row[field])), examined: plan.rows };
}

/** Requested slots with no stored value stay absent. */
export function projectRow(row: Row, fields: readonly string[]): Row {
	return Object.fromEntries(fields.filter(field => Object.hasOwn(row, field)).map(field => [field, row[field]]));
}
