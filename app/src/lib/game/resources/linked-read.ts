import { pairBy } from './package-store';
import type { Field, Row, RowStore, Value } from './rows';

function project<T extends Row>(row: T, fields: readonly Field<T>[]): Partial<T> {
	const selected: Partial<T> = {};
	for (const field of fields) selected[field] = row[field];
	return selected;
}

/** Resolve one root and count the storage and application work separately.
 * Project after joining so lookup keys can stay private to the application. */
export function linkedRead<L extends Row, R extends Row>(
	root: RowStore<L>,
	related: RowStore<R>,
	lookup: { field: Field<L>; value: Value },
	projection: { root: readonly Field<L>[]; related: readonly Field<R>[] },
	join: { left: Field<L>; right: Field<R>; filter: boolean } | undefined,
) {
	const first = root.read({ ...lookup, order: [], limit: 1 });
	const rows: { root: Partial<L>; related: Partial<R> }[] = [];
	let key: Value | undefined;
	let reads = 1, examined = first.rows, storageWork = 0, filterOps = 0, joinOps = 0, matches = 0;
	for (const work of first.work) storageWork += work;

	const row = first.found[0];
	if (row) {
		if (join?.filter) filterOps++;
		if (!join || (join.filter && !projection.related.length)) {
			rows.push({ root: project(row, projection.root), related: {} });
		} else {
			key = row[join.left];
			const probe = related.read({ field: join.right, value: key, order: [], limit: Infinity });
			reads++;
			examined += probe.rows;
			for (const work of probe.work) storageWork += work;
			const pairs = pairBy<L, R, Value>(first.found, probe.found, l => l[join.left], r => r[join.right]);
			matches = pairs.length;
			joinOps = 1 + matches;
			for (const { left, right } of pairs) {
				rows.push({ root: project(left, projection.root), related: project(right, projection.related) });
			}
		}
	}
	return { rows, key, reads, examined, storageWork, filterOps, joinOps, matches };
}
