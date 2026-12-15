import { inspectOrder, type Piece, type RequestSlip } from '../../game/resources/order';
import type { Mark } from './types';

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
