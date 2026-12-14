import type { PackingSlip, Supply } from './packing-slip';

/** A stamped part can be copied without changing the part the customer requested. */
export interface Piece {
	readonly part: number;
	readonly key: string | number;
	readonly revision: number;
	readonly via: Supply;
}
export function piece(part: number, key: Piece['key'], revision = 1, via: Supply = 'primary'): Piece {
	if (!Number.isInteger(part) || part < 0 || part >= 6) throw new RangeError('Unknown part');
	return { part, key, revision, via };
}

interface Well {
	readonly wanted?: Piece;
	readonly actual?: Piece;
	readonly fits: boolean;
}
export interface Inspection {
	readonly wanted: readonly Piece[];
	readonly actual: readonly Piece[];
	readonly wells: readonly Well[];
}

/** Physical orders are bags. First reserve exact matches, then pair outdated
 * revisions for inspection. A spare can never fill a different order. */
export function inspectOrder(wanted: readonly Piece[], actual: readonly Piece[], elapsed = 0, limit = Infinity) {
	const unmatched = new Set(actual.keys());
	function take(item: Piece, exact: boolean) {
		for (const i of unmatched) {
			const p = actual[i];
			if (p.part !== item.part || p.key !== item.key || (exact && p.revision !== item.revision)) continue;
			unmatched.delete(i);
			return p;
		}
	}
	const exact = wanted.map((p) => take(p, true));
	const matched = actual.length - unmatched.size;
	const stale: number[] = [];
	const wells: Well[] = wanted.map((p, i) => {
		const found = exact[i] ?? take(p, false);
		if (found && !exact[i]) stale.push(i);
		return { wanted: p, actual: found, fits: !!exact[i] };
	});
	for (const i of unmatched) wells.push({ actual: actual[i], fits: false });
	const slip: PackingSlip = {
		bays: wanted.map((p, i) => ({ id: p.part, via: exact[i]?.via ?? 'missing' })),
		extras: [...unmatched].map((i) => actual[i].part),
		matched,
		complete: matched === wanted.length && matched === actual.length,
		late: elapsed > limit,
	};
	return { order: { wanted, actual, wells } satisfies Inspection, slip, stale };
}
