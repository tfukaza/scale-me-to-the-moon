import { ReplaySegments } from './replay-segments';
import type { Visit } from './address-trace';

/** Expand short crossings, then wind through the idle part of a lease.
 * The clock stays reversible, including instant refusals and repeated seeks. */
export class AddressPace extends ReplaySegments {
	constructor(visits: readonly Visit[], changes: readonly number[]) {
		super();
		let t = 0;
		const segment = (end: number, budget: number) => {
			if (end <= t) return;
			this.segment(end, budget, 76);
			t = end;
		};
		let edge = 0;
		for (const visit of visits) {
			// Do not skip a gate stroke while winding through idle time.
			while (edge < changes.length && changes[edge] <= visit.at) {
				const at = changes[edge++];
				if (at < t) continue;
				segment(at, 480);
				segment(Math.min(visit.at, at + 12), 210);
			}
			segment(visit.at, 580);
			const end = Math.min(visit.next ?? Infinity, visit.outcome?.at ?? visit.at);
			// Keep the short hops on either side of a long WAN leg legible.
			if (visit.route) for (const leg of visit.route.legs) {
				segment(Math.min(leg.departed ?? t, end), 720);
				segment(Math.min(leg.cutAt ?? leg.at, end), 480);
			}
			segment(end, 720);
			if (visit.outcome?.op === 'reply') segment(Math.min(end + 5, visit.next ?? Infinity), 380);
		}
	}
}
