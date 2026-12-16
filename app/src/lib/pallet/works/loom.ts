import { floorAspectRatio, pickRim, rimPoint } from '../../factory/isometric';
import { pointInside, routeAround, type Footprint } from '../../factory/cable-router';
import { machineRadius, tileSize } from '../../factory/topology';
import type { Point } from '../../game/polyline';
import { WorkshopCamera } from './workshop-camera';
import { groundOffset, nodeFootprint, taskFootprint } from './workshop-deck';

const pitch = tileSize / 2;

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

// A* visits the same junction from several headings. Index the occupied
// half-tile edges once instead of scanning every sleeve on every step.
// A shared vertex can be a clean crossing. A shared edge hides a pulse.
function aisles(bounds: Footprint, aprons: Footprint[]) {
	const apron = 1, horizontal = 2, vertical = 4, junction = 8;
	const width = 2 * Math.ceil(bounds.right / pitch) + 1;
	const zero = (width * width - 1) / 2;
	const cells = new Uint8Array(width * width);
	const index = (p: Point) => zero + Math.round(p.y / pitch) * width + Math.round(p.x / pitch);
	for (const area of aprons) {
		for (let y = Math.floor(area.top / pitch); y * pitch < area.bottom + pitch; y++)
			for (let x = Math.floor(area.left / pitch); x * pitch < area.right + pitch; x++)
				cells[zero + y * width + x] = apron;
	}
	function reserve(path: Point[]) {
		for (let k = 1; k < path.length; k++) {
			const a = index(path[k - 1]), b = index(path[k]);
			const stride = path[k - 1].x === path[k].x ? width : 1;
			for (let n = Math.min(a, b); n < Math.max(a, b); n += stride)
				cells[n] |= junction | (stride === 1 ? horizontal : vertical);
			cells[Math.max(a, b)] |= junction;
		}
	}
	function cost(a: Point, b: Point) {
		const u = index(a), v = index(b);
		const taken = cells[Math.min(u, v)] & (a.x === b.x ? vertical : horizontal);
		// A crossing costs less than going behind a label. Prefer a
		// detour around a machine to sharing an edge with another line.
		return (taken ? 20 : cells[u] & junction ? 3 : 0) + (cells[u] & apron ? 8 : 0);
	}
	return { reserve, cost };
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
	camera = new WorkshopCamera({ w: width, h: height }),
) {
	if (!pairs.length) return [];
	// The router measures a tile in topology units. Its bends and the
	// machines share the same projection even with an odd-sized field.
	const local = (x: number, y: number) => {
		const p = camera.onPlane({ x, y }, 0);
		return { x: p.u * tileSize, y: p.v * tileSize };
	};
	const screen = (p: Point) => camera.project({ u: p.x / tileSize, v: p.y / tileSize, z: 0 });
	// Three-tile pads and four-tile platforms share a ground plane.
	// raisedCable lifts the entire run including its two jacks.
	const radius = (i: number) => (platforms?.has(i) ? nodeFootprint.tiles * pitch : tasks?.has(i) ? taskFootprint.tiles * pitch : machineRadius);
	const centres = coords.map(({ x, y }) => local(x, y - groundOffset));
	const neighbors = coords.map((): number[] => []);
	for (const [i, j] of pairs) {
		neighbors[i].push(j);
		neighbors[j].push(i);
	}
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
		const peers = neighbors[i].filter((k) => facingSide(i, k) === side);
		const axis = side === 'right' || side === 'left' ? 'y' : 'x';
		peers.sort((u, v) => centres[u][axis] - centres[v][axis] || u - v);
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
	// Only small boards can afford exhaustive rerouting. On a busy
	// floor keep the label strips soft and reserve edges on the first pass.
	const refine = coords.length <= 12;
	// The nameplate and switch row start 37px below an ordinary pad.
	// Cover their projected rectangle with overlapping deck diamonds.
	// Include both endpoints, where a returning loop can hide the pulse.
	// Keep the outer columns a half-step inside the nominal quarter-width
	// aisle. The lower button row needs extra clearance on dense screens.
	const reach = Math.min(54, Math.max(36, width / 8 - 12));
	const bottom = Math.min(126, Math.max(104, 37 + width / 6));
	const aprons = coords.flatMap(({ x, y }, i) => {
		if (platforms?.has(i)) return [];
		if (!refine) {
			// Wide floors have a compact label. Standalone tasks leave
			// the lane underneath free for a route to the next bank.
			const tags = [-36, 0, 36].map((dx) => box(local(x + dx, y + 54), pitch / 2));
			if (!tasks?.has(i)) for (const dx of [-48, 0, 48])
				tags.push(box(local(x + dx, y + 74), pitch), box(local(x + dx, y + 94), pitch));
			return tags;
		}
		return [-reach, 0, reach].flatMap((offset) => [
			box(local(x + offset, y + 54), pitch),
			box(local(x + offset, y + 86), pitch),
			box(local(x + offset, y + bottom), pitch),
		]);
	});
	const bounds = box({ x: 0, y: 0 }, width + height);
	const lanes = aisles(bounds, aprons);
	const protectedAreas: Footprint[][] = [];
	function routePair(i: number, j: number, index: number) {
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
			obstacles.push(box(local(coords[k].x, coords[k].y - 81), refine || tasks?.has(k) ? 37 : 60));
		}
		// Favor the aisle between the two machines so paired runs don't
		// cross and recross. Long vertical spans need room to turn.
		const left = Math.min(coords[i].x, coords[j].x),
			right = Math.max(coords[i].x, coords[j].x);
		const slack = Math.max(0, Math.abs(coords[i].y - coords[j].y) * floorAspectRatio - (right - left));
		const cost = (a: Point, b: Point) => {
			const q = screen(a);
			return lanes.cost(a, b) + (!inside(q) ? 25 : q.x < left - slack || q.x > right + slack ? 3 : 0);
		};
		const machines = pads.concat(obstacles);
		if (refine) protectedAreas[index] = endpoints.concat(machines, labels);
		const candidates = [machines, pads];
		if (labels.length) candidates.unshift(machines.concat(labels));
		if (refine && aprons.length) {
			candidates.unshift(machines.concat(aprons));
			if (labels.length) candidates.unshift(machines.concat(labels, aprons));
		}
		// A narrow crop can leave only a half-tile aisle beside the wall.
		// Let the run share that aisle before crossing another pad.
		candidates.push(rims, []);
		for (const places of candidates) {
			// Once the aisle fills, prefer a shared bend to a hidden run.
			const path = routeAround(src.lead, src.side, dest.lead, dest.side, endpoints.concat(places), {
				bounds,
				originX: 0,
				originY: 0,
				pitch,
				// Prefer fewer elbows when following many strands at once.
				bend: refine ? 60 : 10 * pitch,
				congested: places === rims
					? (a, b) => !inside(screen(a)) || !inside(screen(b))
					: cost,
			});
			if (!path) continue;
			const route = [src.base, ...path, dest.base];
			const result = tidy(route);
			if (result.every((p) => inside(screen(p)))) {
				lanes.reserve(result);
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
	}
	// Receipt order can change when a worker picks a different queue.
	// Reserve the same physical strands regardless of who spoke first.
	const order = pairs.map((_, n) => n).sort((a, b) => pairs[a][0] - pairs[b][0] || pairs[a][1] - pairs[b][1]);
	const routes: Point[][] = [];
	for (const k of order) routes[k] = routePair(pairs[k][0], pairs[k][1], k);
	// Once all sockets are pinned, untangle repeated crossings without
	// disturbing a neighboring link. Only accept a short, clear alternative.
	if (!refine) return routes.map((path) => path.map(screen));
	const spans = routes.map(sleeves);
	for (const k of order) {
		const [i, j] = pairs[k];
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
