import { linkedRead } from '../../game/resources/linked-read';
import type { Field, Row, RowStore, Value } from '../../game/resources/rows';

type Selection<L extends Row, R extends Row> = {
	root: readonly Field<L>[];
	related: readonly Field<R>[];
};

function exact<T extends Row>(fields: readonly Field<T>[], actual: Partial<T>, expected: Partial<T>) {
	return Object.keys(actual).length === fields.length && fields.every(field => actual[field] === expected[field]);
}

/** One projection per requested slot. A caller wants one record even if a
 * poorly chosen join key fans out. Only the comparison sees the saved values. */
export function measureLinkedValues<L extends Row, R extends Row, S extends string, Q extends { parts: readonly S[] }>(
	root: RowStore<L>,
	related: RowStore<R>,
	slots: Record<S, Selection<L, R>>,
	orders: readonly {
		request: Q;
		lookup: { field: Field<L>; value: Value };
		expected: { root: Partial<L>; related: Partial<R> };
	}[],
	join?: { left: Field<L>; right: Field<R>; filter: boolean },
) {
	let reads = 0, correct = 0, filterOps = 0, joinOps = 0;
	const receipts = orders.map(({ request, lookup, expected }) => {
		const projection = {
			root: [...new Set(request.parts.flatMap(s => slots[s].root))],
			related: [...new Set(request.parts.flatMap(s => slots[s].related))],
		};
		const receipt = linkedRead(root, related, lookup, projection, join);
		const [answer] = receipt.rows;
		const ok = receipt.rows.length === 1 && exact(projection.root, answer.root, expected.root)
			&& exact(projection.related, answer.related, expected.related);
		if (ok) correct++;
		reads += receipt.reads;
		joinOps += receipt.joinOps;
		filterOps += receipt.filterOps;
		return { request, ...receipt, ok, answer };
	});
	return { receipts, reads, correct, filterOps, joinOps };
}
