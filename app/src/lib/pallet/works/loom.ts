import { floorAspectRatio, pickRim, project, rimPoint, unproject } from '../../factory/isometric';
import { pointInside, routeAround, type Footprint } from '../../factory/cable-router';
import { machineRadius, tileSize } from '../../factory/topology';
import type { Point } from '../../game/polyline';
import { deckOrigin, groundOffset, nodeFootprint, taskFootprint } from './workshop-deck';

const pitch = tileSize / 2;
const origin = project({ x: 0, y: 0 });

function tidy(points: Point[]) {
	const path: Point[] = [];
	for (const p of points) {
		const a = path.at(-2),
			b = path.at(-1);
		if (b && b.x === p.x && b.y === p.y) continue;
		if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) path.pop();
		path.push(p);
	}
	return path;
}
function box({ x, y }: Point, r: number): Footprint {
	return { left: x - r, right: x + r, top: y - r, bottom: y + r };
}
function sleeves(path: Point[]) {
	return path.slice(1).map((p, i) => ({
		left: Math.min(p.x, path[i].x), right: Math.max(p.x, path[i].x),
		top: Math.min(p.y, path[i].y), bottom: Math.max(p.y, path[i].y),
	}));
}
function crossings(a: Footprint[], b: Footprint[]) {
	let count = 0;
	for (const s of a) for (const t of b)
		if (s.left <= t.right && s.right >= t.left && s.top <= t.bottom && s.bottom >= t.top)
			count += 1 + Math.max(0, Math.min(s.right, t.right) - Math.max(s.left, t.left),
				Math.min(s.bottom, t.bottom) - Math.max(s.top, t.top)) / pitch;
	return count;
}
function distance(route: Point[]) {
	return route.reduce((d, p, n) =>
		n ? d + Math.abs(p.x - route[n - 1].x) + Math.abs(p.y - route[n - 1].y) : 0, 0);
}

/** Each link owns two distinct jacks. The campaign router operates in deck
 * coordinates, so project its candidates to keep them inside a portrait crop. */
export function loom(
	width: number,
	height: number,
	coords: readonly Point[],
	pairs: readonly [number, number][],
	platforms?: { has(i: number): boolean },
	receivers?: readonly boolean[],
	tasks?: ReadonlySet<number>,
) {
	// Translate the projection to the workshop's deck vertex. This keeps
	// every board-space turn integral, even on odd-sized portrait floors.
	const { cx, cy } = deckOrigin({ w: width, h: height });
	const dx = cx - origin.x;
	const dy = cy - origin.y;
	const local = (x: number, y: number) => unproject({ x: x - dx, y: y - dy });
	const screen = (p: Point) => {
		const { x, y } = project(p);
		return { x: x + dx, y: y + dy };
	};
	// Three-tile pads and four-tile platforms share a ground plane.
	// raisedCable lifts the entire run including its two jacks.
	const radius = (i: number) => (platforms?.has(i) ? nodeFootprint.tiles * pitch : tasks?.has(i) ? taskFootprint.tiles * pitch : machineRadius);
	const centres = coords.map(({ x, y }) => local(x, y - groundOffset));
	const facingSide = (i: number, j: number) => {
		const a = centres[i], b = centres[j];
		const du = b.x - a.x, dv = b.y - a.y;
		// Corner-to-corner pads can lack room for opposing leads. Turn
		// one jack onto the adjoining wall, regardless of link direction.
		if (
			i > j &&
			Math.max(Math.abs(du), Math.abs(dv)) < radius(i) + radius(j) + 2 * pitch &&
			Math.min(Math.abs(du), Math.abs(dv)) >= Math.max(radius(i), radius(j)) + pitch
		) {
			if (Math.abs(du) >= Math.abs(dv)) return dv > 0 ? 'bottom' : 'top';
			return du > 0 ? 'right' : 'left';
		}
		return pickRim(a, radius(i), b).side;
	};
	const jack = (i: number, j: number) => {
		const a = centres[i];
		const side = facingSide(i, j);
		const peers = pairs
			.flatMap(([u, v]) => (i === u ? [v] : i === v ? [u] : []))
			.filter((k) => facingSide(i, k) === side);
		const axis = side === 'right' || side === 'left' ? 'y' : 'x';
		peers.sort((u, v) => centres[u][axis] - centres[v][axis]);
		// Keep an empty half-tile at each corner. Spread sparse jacks
		// apart, then pack densely enough for five peers on a short wall.
		const span = peers.length - 1;
		const reach = Math.min(span, radius(i) / pitch - 1);
		// On a short front wall, the middle and outer slots leave the
		// controls below clear. Only use the inner corner when necessary.
		const front = !platforms?.has(i) && (side === 'bottom' || side === 'right');
		const slot = peers.indexOf(j);
		// PostgreSQL draws waiting loads up its left apron. Use the
		// free end of that wall so the jack and its lead stay in front
		// of the moving tray and clear of the queue behind it.
		const inlet = receivers?.[i] && side === 'bottom' && span < 2;
		const offset = inlet
			? pitch * (1 + slot)
			: front && span <= reach
			? pitch * (slot - span)
			: span
				? pitch * (Math.round((2 * reach * slot) / span) - reach)
				: 0;
		const port = { side, offset };
		// Rounding the first corner immediately would put the curved
		// strand back under the queue. Stay straight past the tray lip.
		let length = inlet ? (4 - slot) * pitch : pitch;
		let lead = rimPoint(a, radius(i) + length, port);
		while (length > pitch && (!inside(screen(lead)) ||
			centres.some((other, k) => k !== i && pointInside(lead, box(other, radius(k)), pitch)))) {
			length -= pitch;
			lead = rimPoint(a, radius(i) + length, port);
		}
		return {
			side: port.side,
			base: rimPoint(a, radius(i), port),
			lead,
		};
	};
	const inside = ({ x, y }: Point) => x >= 16 && x <= width - 16 && y >= 24 && y <= height - 20;
	// The nameplate and switch row start 37px below an ordinary pad.
	// Cover their projected rectangle with overlapping deck diamonds.
	// Include both endpoints, where a returning loop can hide the pulse.
	// Keep the outer columns a half-step inside the nominal quarter-width
	// aisle. The lower button row needs extra clearance on dense screens.
	const reach = Math.min(54, Math.max(36, width / 8 - 12));
	const bottom = Math.min(126, Math.max(104, 37 + width / 6));
	const aprons = coords.flatMap(({ x, y }, i) => {
		if (platforms?.has(i)) return [];
		return [-reach, 0, reach].flatMap((offset) => [
			box(local(x + offset, y + 54), pitch),
			box(local(x + offset, y + 86), pitch),
			box(local(x + offset, y + bottom), pitch),
		]);
	});
	const bounds = box({ x: 0, y: 0 }, width + height);
	const previous: Point[][] = [];
	const protectedAreas: Footprint[][] = [];
	const routes = pairs.map(([i, j]) => {
		const src = jack(i, j),
			dest = jack(j, i);
		// Both leads extend at least one half-tile outside the apron.
		// Keep a crowded run from curling back under
		// its own machine when it tries to avoid a neighboring cable.
		const endpoints = [box(centres[i], radius(i)), box(centres[j], radius(j))];
		const obstacles: Footprint[] = [];
		const pads: Footprint[] = [];
		const rims: Footprint[] = [];
		const labels: Footprint[] = [];
		for (const [k, center] of centres.entries()) {
			if (k === i || k === j) continue;
			pads.push(box(center, radius(k)));
			rims.push(box(center, radius(k) - pitch));
			// A cable behind the nameplate of an intervening host appears to
			// terminate on it. Reserve its apron on the first routing attempt.
			if (platforms?.has(k)) {
				for (let x = -64; x <= 112; x += 44)
					labels.push(box(local(coords[k].x + x, coords[k].y + 79), 39));
			}
			// Also keep out from behind the head and its hood.
			obstacles.push(box(local(coords[k].x, coords[k].y - 81), 37));
		}
		// Favor the aisle between the two machines so paired runs don't
		// cross and recross. Long vertical spans need room to turn.
		const left = Math.min(coords[i].x, coords[j].x),
			right = Math.max(coords[i].x, coords[j].x);
		const slack = Math.max(0, Math.abs(coords[i].y - coords[j].y) * floorAspectRatio - (right - left));
		const busy = (p: Point, softAprons: boolean) => {
			const q = screen(p);
			if (!inside(q) || q.x < left - slack || q.x > right + slack) return true;
			if (softAprons) for (const apron of aprons) if (pointInside(p, apron, pitch)) return true;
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
		const machines = pads.concat(obstacles);
		protectedAreas.push(endpoints.concat(machines, labels));
		const candidates = [machines, pads];
		if (labels.length) candidates.unshift(machines.concat(labels));
		if (aprons.length) {
			candidates.unshift(machines.concat(aprons));
			if (labels.length) candidates.unshift(machines.concat(labels, aprons));
		}
		// A narrow crop can leave only a half-tile aisle beside the wall.
		// Let the run share that aisle before crossing another pad.
		candidates.push(rims, []);
		for (const places of candidates) {
			// Once the aisle fills, prefer a shared bend to a hidden run.
			const softAprons = aprons.length > 0 && !places.includes(aprons[0]);
			const path = routeAround(src.lead, src.side, dest.lead, dest.side, endpoints.concat(places), {
				bounds,
				originX: 0,
				originY: 0,
				pitch,
				bend: 60,
				congested: places === rims
					? (a, b) => !inside(screen(a)) || !inside(screen(b))
					: (a, b) => busy(a, softAprons) || busy(b, softAprons),
			});
			if (!path) continue;
			const route = [src.base, ...path, dest.base];
			const result = tidy(route);
			if (result.every((p) => inside(screen(p)))) {
				previous.push(route);
				return result;
			}
		}
		// The two sockets can face a deck edge with no room to run a lead.
		// A short series of alternating sleeves stays close to the direct path.
		const a = src.base,
			b = dest.base;
		const count = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / tileSize));
		const path = [a];
		for (let k = 1; k <= count; k++) {
			const x = a.x + pitch * Math.round(((b.x - a.x) * k) / (pitch * count)),
				y = a.y + pitch * Math.round(((b.y - a.y) * k) / (pitch * count));
			const e = path[path.length - 1];
			path.push(inside(screen({ x, y: e.y })) ? { x, y: e.y } : { x: e.x, y }, { x, y });
		}
		return tidy(path);
	});
	// Once all sockets are pinned, untangle repeated crossings without
	// disturbing a neighboring link. Only accept a short, clear alternative.
	const spans = routes.map(sleeves);
	for (const [k, [i, j]] of pairs.entries()) {
		const before = spans.map((other, n) => n === k ? 0 : crossings(spans[k], other));
		if (!before.some((count) => count > 1)) continue;
		const src = jack(i, j), dest = jack(j, i);
		const walls = protectedAreas[k];
		// Keep the full control bank near stacked platforms. Elsewhere
		// the rail directly below each nameplate is enough.
		if (coords.some((_, n) => platforms?.has(n))) walls.push(...aprons);
		else for (const p of coords) for (const dx of [-36, 0, 36])
			for (const dy of [54, 86]) walls.push(box(local(p.x + dx, p.y + dy), pitch));
		const neighbors = spans.flatMap((run, n) => n === k ? [] : run);
		// A diagonal pair may have to cross once. Keep the other runs
		// expensive even if treating them as walls left no direct path.
		for (const obstacles of [walls.concat(neighbors), walls]) {
			const path = routeAround(src.lead, src.side, dest.lead, dest.side, obstacles, {
				bounds, originX: 0, originY: 0, pitch, bend: 60,
				congested: (a, b) => !inside(screen(a)) || !inside(screen(b)) ||
					(obstacles === walls && neighbors.some((s) => pointInside(a, s, 1) || pointInside(b, s, 1))),
			});
			if (!path) continue;
			const candidate = tidy([src.base, ...path, dest.base]);
			if (candidate.length > routes[k].length || distance(candidate) > distance(routes[k]) + tileSize) continue;
			if (!candidate.every((p) => inside(screen(p)))) continue;
			const next = sleeves(candidate);
			const after = spans.map((other, n) => n === k ? 0 : crossings(next, other));
			if (after.some((c, n) => c > before[n]) || !after.some((c, n) => c < before[n])) continue;
			routes[k] = candidate;
			spans[k] = next;
			break;
		}
	}
	return routes.map((path) => path.map(screen));
}
