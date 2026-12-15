import { requestSlip, type Piece, type RequestSlip } from './order';

export interface ParcelTemplate {
	readonly operation: RequestSlip['operation'];
	readonly object: RequestSlip['object'];
	readonly address: string;
	readonly parts: readonly Piece[];
}

/** Fixed-rate source in whole simulated milliseconds. Each dispatch arms only
 * its successor, independent of when the previous parcel finishes processing. */
export function scheduleParcels(
	clock: { at(at: number, perform: () => void): void },
	{ first, every, until }: { first: number; every: number; until: number },
	{ operation, object, address, parts }: ParcelTemplate,
	emit: (request: RequestSlip) => void,
): void {
	if (![first, every, until].every(Number.isSafeInteger) || first < 0 || every <= 0 || until < 0)
		throw new RangeError('Expected nonnegative times and a positive interval in whole milliseconds.');

	const copy = (part: Piece) => ({ ...part });
	const stamps = parts.map(copy);
	function arm(index: number) {
		const at = first + index * every;
		if (at >= until) return;
		clock.at(at, () => {
			emit(requestSlip(at, operation, object, address, stamps.map(copy)));
			arm(index + 1);
		});
	}
	arm(0);
}
