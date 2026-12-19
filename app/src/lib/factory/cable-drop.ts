import type { Point } from '$lib/game/polyline';
import { unproject } from './isometric';
import { type Board, type Connection } from './topology';

/**
 * How a machine dropped onto a cable joins it.
 * - `cut`: the cable is cut and both halves plug into the machine, which now relays its traffic.
 * - `tap`: the cable stays, and the machine is cabled to both of its ends.
 * - `branch`: the cable stays, and the machine is cabled to its source alone.
 */
export type CableDrop = 'cut' | 'tap' | 'branch';

/** How far from the middle of a footprint a cable may run and still count as lying under the machine. */
const cableDropReach = 32;

function distance(p: Point, a: Point, b: Point) {
	const dx = b.x - a.x, dy = b.y - a.y;
	const span = dx * dx + dy * dy;
	const t = span ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span)) : 0;
	return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/**
 * The cables that run under a machine standing at `center`, the one nearest its middle first.
 * `paths` holds drawn runs in screen space, as `cablePaths` returns them. `center` is a floor position.
 */
export function cablesUnder(paths: ReadonlyMap<string, readonly Point[]>, center: Point, reach = cableDropReach) {
	const found: { id: string; gap: number }[] = [];
	for (const [id, points] of paths) {
		let gap = Infinity, previous: Point | undefined;
		for (const point of points) {
			const next = unproject(point);
			if (previous) gap = Math.min(gap, distance(center, previous, next));
			previous = next;
		}
		if (gap <= reach) found.push({ id, gap });
	}
	return found.sort((a, b) => a.gap - b.gap).map(cable => cable.id);
}

/** The cables a board has once `machine` has joined `cable`. New cables carry no installation id yet. */
export function linksAfterDrop(links: readonly Connection[], machine: string, cable: Connection, drop: CableDrop) {
	const [from, to, , , rims] = cable;
	const inward: Connection = [from, machine], onward: Connection = [machine, to];
	if (drop !== 'cut') return [...links, inward, ...(drop === 'tap' ? [onward] : [])];
	// Each half keeps the face the player chose on the machine it still reaches.
	if (rims?.[from]) inward[4] = { [from]: rims[from] };
	if (rims?.[to]) onward[4] = { [to]: rims[to] };
	return links.flatMap(link => link[0] === from && link[1] === to ? [inward, onward] : [link]);
}

/** What joining a cable does, for a hint or a log line: "goes between A and B", "connects to A". */
export function dropSummary(board: Board, drop: CableDrop, cable: Connection) {
	const label = (id: string) => board.nodes.find(node => node.id === id)?.label ?? id;
	return drop === 'cut' ? 'goes between ' + label(cable[0]) + ' and ' + label(cable[1])
		: 'connects to ' + label(cable[0]) + (drop === 'tap' ? ' and ' + label(cable[1]) : '');
}
