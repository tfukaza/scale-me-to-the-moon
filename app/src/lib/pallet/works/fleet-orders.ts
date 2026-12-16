import { inspectOrder, type Piece, type RequestSlip } from '../../game/resources/order';
import type { Mark } from './types';

/** Number a finite batch by arrival. Engine ids also count provisioned
 * Pods, but adding a Pod or retrying a job must not relabel the cargo. */
export class PackageNumbers {
	private readonly labels = new Map<number, number>();

	numberFor(id: number) {
		const known = this.labels.get(id);
		if (known !== undefined) return known;
		const number = this.labels.size + 1;
		this.labels.set(id, number);
		return number;
	}
}

/** Keep the incoming label, the independent packing promise and the observed
 * reply separate. A failed copy must stay empty even if a later retry works. */
export function pack(
	mark: Mark,
	request: RequestSlip,
	wanted: readonly Piece[],
	delivered: readonly Piece[],
	stage?: Mark['stage'],
	deadline = Infinity,
) {
	Object.assign(mark, inspectOrder(wanted, delivered, mark.at - request.at, deadline));
	mark.request = request;
	mark.stage = stage;
	return mark;
}
