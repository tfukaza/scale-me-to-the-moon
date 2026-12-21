import type { TrafficView } from '../../game/traffic';
import type { Trace as GridTrace } from '../../game/resources/module-grid';

/** A place packets were lost, other than on a deck: over a building, or on the fiber between two. */
export interface LossPlace {
	readonly node?: string;
	readonly cable?: string;
	/** How many were lost there within the callout's hold. */
	count: number;
	/** When the latest of them was lost, in simulated ms. */
	at: number;
}

/**
 * What was lost in the `windowMs` simulated ms up to `now`, read from the record alone: a packet a building turned
 * away or dropped, and a request that never came out of a fiber. Losses at one building or on one fiber share one
 * place, which counts them. `trays` counts the trays that stopped on a deck in that time; each is shown where it stopped.
 */
export function lossesAt(traffic: TrafficView, now: number, windowMs: number) {
	const places = new Map<string, LossPlace>();
	const from = now - windowMs;
	let trays = 0;
	// A request a platform turned away because its tray stopped is shown where the tray stopped.
	let stopped: Map<string, GridTrace[]> | undefined;
	for (const w of traffic.walks ?? []) {
		const t = w.trace;
		if (!t.stop || !t.steps.length) continue;
		const at = w.node + '/' + t.key;
		const list = (stopped ??= new Map()).get(at);
		if (list) list.push(t);
		else stopped.set(at, [t]);
		if (t.end <= now && t.end > from) trays++;
	}
	const lose = (place: string, at: number, node?: string, cable?: string) => {
		const spot = places.get(place);
		if (!spot) places.set(place, { node, cable, count: 1, at });
		else {
			spot.count++;
			if (at > spot.at) spot.at = at;
		}
	};
	for (const s of traffic.stays) {
		if (!s.lost || s.end > now || s.end <= from) continue;
		if (stopped?.get(s.node + '/' + s.key)?.some(t => t.steps[0].arrive <= s.end + 1 && t.end >= s.arrive - 1)) continue;
		lose(s.node, s.end, s.node);
	}
	// A failure on its way home is a reply; only a request that never arrived was lost on the fiber.
	for (const leg of traffic.legs) {
		if (!leg.lost || leg.reply || leg.t1 > now || leg.t1 <= from) continue;
		lose(leg.cable, leg.t1, undefined, leg.cable);
	}
	return { places, trays };
}
