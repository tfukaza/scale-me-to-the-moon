import { pickRim, project, rimPoint, unproject } from '../../factory/isometric';
import { routeAround, type Footprint } from '../../factory/cable-router';
import { machineRadius } from '../../factory/topology';
import type { Point } from '../../game/polyline';

function tidy(points: Point[]) {
	const path: Point[] = [];
	for (const p of points) {
		const a = path.at(-2),
			b = path.at(-1);
		if (b && b.x === p.x && b.y === p.y) continue;
		if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) path.pop();
		path.push(p);
	}
	return path.map(project);
}
function box({ x, y }: Point, r: number): Footprint {
	return { left: x - r, right: x + r, top: y - r, bottom: y + r };
}

/** Each link owns two distinct jacks. The campaign router operates in deck
 * coordinates, so project its candidates to keep them inside a portrait crop. */
export function loom(
	width: number,
	height: number,
	coords: readonly Point[],
	pairs: readonly [number, number][],
	platforms?: { has(i: number): boolean },
) {
	const radius = (i: number) => (platforms?.has(i) ? machineRadius * (16 / 9) : machineRadius);
	const centres = coords.map(({ x, y }, i) => unproject({ x, y: y - (platforms?.has(i) ? 11 : 16) }));
	const jack = (i: number, j: number) => {
		const a = centres[i],
			b = centres[j];
		const facing = pickRim(a, radius(i), b);
		const peers = pairs
			.flatMap(([u, v]) => (i === u ? [v] : i === v ? [u] : []))
			.filter((k) => pickRim(a, radius(i), centres[k]).side === facing.side);
		const axis = facing.side === 'right' || facing.side === 'left' ? 'y' : 'x';
		peers.sort((u, v) => centres[u][axis] - centres[v][axis]);
		const offset = Math.round(24 * (peers.indexOf(j) - (peers.length - 1) / 2));
		const port = { side: facing.side, offset };
		return {
			side: port.side,
			base: rimPoint(a, radius(i), port),
			lead: rimPoint(a, radius(i) + 18, port),
		};
	};
	const inside = ({ x, y }: Point) => x >= 16 && x <= width - 16 && y >= 24 && y <= height - 20;
	const bounds = box(unproject({ x: width / 2, y: height / 2 }), width + height);
	const previous: Point[][] = [];
	return pairs.map(([i, j]) => {
		const src = jack(i, j),
			dest = jack(j, i);
		const obstacles: Footprint[] = [];
		const labels: Footprint[] = [];
		for (const [k, center] of centres.entries()) {
			if (k === i || k === j) continue;
			obstacles.push(box(center, radius(k)));
			// A cable behind the nameplate of an intervening host appears to
			// terminate on it. Reserve its apron on the first routing attempt.
			if (platforms?.has(k)) {
				for (let x = -64; x <= 112; x += 44)
					labels.push(box(unproject({ x: coords[k].x + x, y: coords[k].y + 79 }), 39));
			}
			// Also keep out from behind the head and its hood.
			obstacles.push(box(unproject({ x: coords[k].x, y: coords[k].y - 81 }), 37));
		}
		const busy = (p: Point) => {
			if (!inside(project(p))) return true;
			for (const path of previous)
				for (let n = 1; n < path.length; n++) {
					const a = path[n - 1],
						b = path[n];
					if (
						a.x === b.x
							? Math.abs(p.x - a.x) < 12 && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
							: Math.abs(p.y - a.y) < 12 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x)
					)
						return true;
				}
			return false;
		};
		const candidates = [obstacles, obstacles.filter((_, k) => !(k % 2)), []];
		if (labels.length) candidates.unshift(obstacles.concat(labels));
		for (const places of candidates) {
			const path = routeAround(src.lead, src.side, dest.lead, dest.side, places, {
				bounds,
				originX: centres[0].x,
				originY: centres[0].y,
				pitch: 24,
				bend: 60,
				congested: (a, b) => busy(a) || busy(b),
			});
			if (!path) continue;
			const route = [src.base, ...path, dest.base];
			const result = tidy(route);
			if (result.every(inside)) {
				previous.push(route);
				return result;
			}
		}
		// The two sockets can face a deck edge with no room to run a lead.
		// A short series of alternating sleeves stays close to the direct path.
		const a = src.base,
			b = dest.base;
		const count = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 36));
		const path = [a];
		for (let k = 1; k <= count; k++) {
			const x = a.x + ((b.x - a.x) * k) / count,
				y = a.y + ((b.y - a.y) * k) / count;
			const e = path[path.length - 1];
			path.push(inside(project({ x, y: e.y })) ? { x, y: e.y } : { x: e.x, y }, { x, y });
		}
		return tidy(path);
	});
}
