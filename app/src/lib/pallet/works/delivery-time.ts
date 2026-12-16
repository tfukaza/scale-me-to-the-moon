import { timestamp } from './playback';
import type { Machine, Mark } from './types';

/** A customer measures from dispatch. Internal milestones and unfinished
 * orders are points on the replay clock, even if they carry the same slip. */
export function deliveryTime(mark: Mark, destination: Machine) {
	if (mark.roundTripMs !== undefined) return 'in ' + timestamp(mark.roundTripMs);
	if (destination === 'client' && mark.op === 'reply' && mark.request)
		return 'in ' + timestamp(mark.at - mark.request.at);
	return 'at ' + timestamp(mark.at);
}
