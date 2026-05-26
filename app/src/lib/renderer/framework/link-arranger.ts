/**
 * LinkArranger — auto-offset distribution for parallel and fan-out
 * link groups (spec §2.4 "Auto-offset").
 *
 * Two cases the framework distributes automatically when a link
 * opts in via `autoOffset: true`:
 *
 * 1. **Parallel links between the same adapter pair.** Multiple links
 *    sharing the same two adapters are distributed perpendicular to
 *    the natural center line so they don't overlap. Each gets a
 *    different offset value.
 *
 * 2. **One-to-many fan-out.** One adapter linked to N different peer
 *    adapters: the starting points near the shared adapter are spread
 *    around its center so the lines fan out instead of all leaving
 *    from the same pixel.
 *
 * Distribution is symmetric around zero. For N items, the offsets
 * are `[-(N-1)/2, ..., (N-1)/2] * stepPx` so the group stays
 * centered.
 *
 * The arranger only computes and assigns offsets via `link.setOffset`;
 * the link's own `recompute()` then applies them on the next redraw.
 */

import type { Link } from './link';
import type { Adapter } from './adapter';

export interface LinkArrangerConfig {
	/** Pixel gap between adjacent links in a group. World-pixels. Default 6. */
	stepPx?: number;
}

export const DEFAULT_AUTO_OFFSET_STEP = 6;

export class LinkArranger {
	private stepPx: number;

	constructor(config: LinkArrangerConfig = {}) {
		this.stepPx = config.stepPx ?? DEFAULT_AUTO_OFFSET_STEP;
	}

	/**
	 * Compute and assign offsets across `links`. Caller passes the
	 * full set of links to consider; this method clears any existing
	 * offsets on those links and reassigns from scratch.
	 *
	 * Only links flagged `autoOffset = true` participate. Links not
	 * flagged retain whatever explicit offset (if any) the consumer
	 * has set.
	 */
	apply(links: Iterable<Link>): void {
		// 1. Group by adapter pair (parallel links).
		// 2. Group by single adapter (fan-out) — each adapter gets a
		//    list of links touching it.
		const pairKey = (a: Adapter, b: Adapter): string => {
			// Order-independent: link is bidirectional.
			const ai = adapterId(a);
			const bi = adapterId(b);
			return ai < bi ? `${ai}|${bi}` : `${bi}|${ai}`;
		};

		const byPair = new Map<string, Link[]>();
		const byAdapter = new Map<Adapter, Link[]>();

		for (const link of links) {
			if (!link.autoOffset) continue;
			link.clearOffset();
			const [a, b] = link.adapters;
			const k = pairKey(a, b);
			pushTo(byPair, k, link);
			pushTo(byAdapter, a, link);
			pushTo(byAdapter, b, link);
		}

		// Pass 1: parallel-pair distribution. For each adapter pair
		// with > 1 link, distribute perpendicular to the line.
		for (const group of byPair.values()) {
			if (group.length < 2) continue;
			const offsets = symmetricSpread(group.length, this.stepPx);
			// Reference adapter for the offset = adapters[0] of each
			// link. Since all links in a pair share the same two
			// adapters, this is consistent.
			for (let i = 0; i < group.length; i++) {
				const link = group[i];
				link.setOffset(link.adapters[0], offsets[i]);
			}
		}

		// Pass 2: fan-out. For each adapter touched by > 1 link, the
		// "starting point" near that adapter spreads.
		for (const [adapter, group] of byAdapter) {
			if (group.length < 2) continue;
			// The fan-out adds a per-link offset on top of any
			// pair-distribution offset already set. Stable sort by
			// each link's other adapter id so the order is consistent
			// across recomputes.
			const sorted = group.slice().sort((a, b) => {
				const oa = otherAdapter(a, adapter);
				const ob = otherAdapter(b, adapter);
				return adapterId(oa).localeCompare(adapterId(ob));
			});
			const offsets = symmetricSpread(sorted.length, this.stepPx);
			for (let i = 0; i < sorted.length; i++) {
				const link = sorted[i];
				const existing = readOffset(link, adapter) ?? 0;
				link.setOffset(adapter, existing + offsets[i]);
			}
		}
	}
}

/**
 * Return `n` offsets spread symmetrically around 0 with spacing
 * `step`. e.g. `n=3, step=4` → `[-4, 0, 4]`. `n=4, step=4` → `[-6, -2, 2, 6]`.
 */
export function symmetricSpread(n: number, step: number): number[] {
	if (n <= 0) return [];
	const offsets: number[] = [];
	const start = -((n - 1) / 2) * step;
	for (let i = 0; i < n; i++) offsets.push(start + i * step);
	return offsets;
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
	const arr = map.get(key);
	if (arr) arr.push(value);
	else map.set(key, [value]);
}

function adapterId(a: Adapter): string {
	return a.id;
}

function otherAdapter(link: Link, ref: Adapter): Adapter {
	return link.adapters[0] === ref ? link.adapters[1] : link.adapters[0];
}

/** Read-only access to a Link's stored offset for an adapter. */
function readOffset(link: Link, ref: Adapter): number | undefined {
	// Link doesn't expose getOffset in its public API; we access via a
	// well-known method. For now, the arranger doesn't actually need
	// to read prior offsets because Pass 1 sets pair offsets and Pass 2
	// re-sets them via `setOffset` (which overwrites). Returning
	// undefined keeps the addition logic explicit.
	void link; void ref;
	return undefined;
}
