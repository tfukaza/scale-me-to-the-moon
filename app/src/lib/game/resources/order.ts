import { missedDeadline } from './deadline';
import type { PackingSlip, Supply } from './packing-slip';

const partCount = 6;
/** A kit's family stamp stays on the ticket. Expose the interchangeable
 * part only if the actual supplied value contains exactly one beside it.
 * Unknown shapes and ambiguous bundles stay sealed. No expected revision
 * or customer entitlement is available to the machinery. */
export function kitInsert(contents?: number, stamp?: number) {
	if (!contents || stamp === undefined || !Number.isInteger(stamp) || stamp < 0 || stamp >= partCount ||
		!Number.isInteger(contents) || contents < 1 || contents >= (1 << partCount) || !(contents & (1 << stamp))) return;
	const insert = contents ^ (1 << stamp);
	if (insert && (insert & (insert - 1)) === 0) return Math.log2(insert);
}

/** A stamped part can be copied without changing the part the customer requested. */
export interface Piece {
	readonly part: number;
	readonly key: string | number;
	readonly revision: number;
	readonly via: Supply;
	/** The packaged payload that travelled with this record. Matching
	 * remains by part, key and revision, independent of its presentation. */
	readonly cargo?: string;
	/** Printed legend for paper records. Matching still uses the typed part, key and revision. */
	readonly stamp?: 'ID' | 'Queued' | 'Running' | 'Completed' | 'Failed';
}
export function piece(part: number, key: Piece['key'], revision = 1, via: Supply = 'primary'): Piece {
	if (!Number.isInteger(part) || part < 0 || part >= partCount) throw new RangeError('Unknown part');
	return { part, key, revision, via };
}

/** A lookup key has no product revision. An omitted part identifies a whole linked row. */
export interface RecordKey {
	readonly key: number;
	readonly part?: number;
}

interface Well {
	readonly reference?: RecordKey;
	readonly wanted?: Piece;
	readonly actual?: Piece;
	readonly fits: boolean;
}
// A reference occupies a well but can never count as a delivered part.
export function referenceWell(reference: RecordKey): Well {
	return { reference, fits: true };
}

export interface Inspection {
	readonly wanted: readonly Piece[];
	readonly actual: readonly Piece[];
	readonly wells: readonly Well[];
}

/** Display two editions of the same stamped kit side by side in the
 * delivery's physical order. The packing slip still grades both pieces
 * by revision. Only the insert well calls out the change of contents. */
export function compareKitEditions(order: Inspection, stamp: number) {
	function pair(parts: readonly Piece[]) {
		if (parts.length !== 2) return;
		const index = parts[0].part === stamp ? 1 : 0;
		const tag = parts[1 - index], insert = parts[index];
		if (tag.part !== stamp || insert.part === stamp ||
			tag.key !== insert.key || tag.revision !== insert.revision) return;
		return { tag, insert, index };
	}
	const got = pair(order.actual), need = pair(order.wanted);
	if (!got || !need || got.tag.key !== need.tag.key || got.tag.revision === need.tag.revision) return;
	const wells = order.actual.map((actual, i) => i === got.index
		? { actual, wanted: need.insert, fits: false }
		: { actual, wanted: need.tag, fits: true });
	return { order: { ...order, wells }, stale: [got.index], received: got.insert, requested: need.insert };
}

/** The pallet at dispatch. Reads carry lookup stamps or an empty tray.
 * Neither the expected return nor the chosen store belongs on this slip. */
export interface RequestSlip {
	readonly at: number;
	readonly operation: 'Create' | 'Read' | 'Update' | 'Delete';
	readonly object: 'Package' | 'Blueprint' | 'Receipt';
	readonly address: string;
	/** Optional short destination, distinct from a full query such as a requested page. */
	readonly recipient?: string;
	/** Requested rendition. Two jobs can refer to the same original. */
	readonly rendition?: { readonly media: 'film' | 'model' };
	readonly order: Inspection;
}

export function requestSlip(
	at: number,
	operation: RequestSlip['operation'],
	object: RequestSlip['object'],
	address: string,
	parts: readonly Piece[] = [],
): RequestSlip {
	return { at, operation, object, address, order: inspectOrder(parts, parts).order };
}

/** Physical orders are bags. First reserve exact matches, then pair outdated
 * revisions for inspection. A spare can never fill a different order. */
export function inspectOrder(
	wanted: readonly Piece[],
	actual: readonly Piece[],
	elapsed = 0,
	limit = Infinity,
) {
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
	const late = missedDeadline(elapsed, limit);
	const slip: PackingSlip = {
		bays: wanted.map((p, i) => ({ id: p.part, via: exact[i]?.via ?? 'missing' })),
		extras: [...unmatched].map((i) => actual[i].part),
		matched,
		complete: matched === wanted.length && matched === actual.length,
		late,
		lateByMs: late ? elapsed - limit : undefined,
	};
	return { order: { wanted, actual, wells } satisfies Inspection, slip, stale };
}

/** An ordered stack keeps the physical delivery sequence. A correct part
 * in the wrong slot cannot silently trade places with its neighbour. */
export function inspectPage(
	wanted: readonly Piece[],
	actual: readonly Piece[],
	elapsed = 0,
	limit = Infinity,
) {
	const wells: Well[] = [];
	const stale: number[] = [];
	const bays: PackingSlip['bays'][number][] = [];
	const extras: number[] = [];
	let matched = 0;
	for (let i = 0; i < Math.max(wanted.length, actual.length); i++) {
		const expected = wanted[i],
			received = actual[i];
		const same = !!expected && !!received && expected.part === received.part && expected.key === received.key;
		const fits = same && expected.revision === received.revision;
		if (fits) matched++;
		else if (same) stale.push(i);
		wells.push({ wanted: expected, actual: received, fits });
		if (expected) bays.push({ id: expected.part, via: fits ? received.via : 'missing' });
		else extras.push(received.part);
	}
	const late = missedDeadline(elapsed, limit);
	const slip: PackingSlip = {
		bays,
		extras,
		matched,
		complete: matched === wanted.length && matched === actual.length,
		late,
		lateByMs: late ? elapsed - limit : undefined,
	};
	return { order: { wanted, actual, wells } satisfies Inspection, slip, stale };
}
