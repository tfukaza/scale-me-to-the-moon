import { floorAspectRatio, pickRim, rimPoint, rimSides } from '../../factory/isometric';
import { pointInside, routeAround, type Footprint, type Side } from '../../factory/cable-router';
import { machineRadius, tileSize, type RimPort } from '../../factory/topology';
import type { Point } from '../../game/polyline';
import { fiberPitchLimit } from './cable-key';
import { halfTile, WorkshopCamera, type Foundation } from '$lib/render/workshop-camera';
import { groundOffset, nodeFootprint, taskFootprint } from './workshop-deck';

const pitch = tileSize / 2;

export interface FixedJack {
	readonly peer: number;
	readonly port: RimPort;
}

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
function box({ x, y }: Point, r: number, depth = r): Footprint {
	return { left: x - r, right: x + r, top: y - depth, bottom: y + depth };
}
// A* visits the same junction from several headings. Index the occupied
// half-tile edges once instead of scanning every sleeve on every step.
// Crossing a strand costs nothing. Running along it saves a little floor.
function aisles(bounds: Footprint, aprons: Footprint[], apronCost: number) {
	// Each vertex owns the two positive-going edges. Three bits per
	// edge count fibers in either direction. A crossing stays independent.
	const apron = 64, horizontal = 1, vertical = 8;
	const width = 2 * Math.ceil(bounds.right / pitch) + 1;
	const zero = (width * width - 1) / 2;
	const cells = new Uint8Array(width * width);
	const index = (p: Point) => zero + Math.round(p.y / pitch) * width + Math.round(p.x / pitch);
	for (const area of aprons) {
		for (let y = Math.floor(area.top / pitch); y * pitch < area.bottom + pitch; y++)
			for (let x = Math.floor(area.left / pitch); x * pitch < area.right + pitch; x++)
				cells[zero + y * width + x] = apron;
	}
	function reserve(from: Point, to: Point) {
		const a = index(from), b = index(to);
		const stride = from.x === to.x ? width : 1;
		for (let n = Math.min(a, b); n < Math.max(a, b); n += stride)
			cells[n] += stride === 1 ? horizontal : vertical;
	}
	function cost(a: Point, b: Point, tight = false) {
		const u = index(a), v = index(b);
		const cell = cells[Math.min(u, v)];
		const count = (a.x === b.x ? cell >> 3 : cell) & 7;
		if (count >= fiberPitchLimit) return Infinity;
		// Charge only new stretches of floor. The small surcharge breaks
		// ties in favor of a bundle without sending short runs on detours.
		return (count ? 0 : 0.5) + (!tight && (cells[u] & apron) ? apronCost : 0);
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
	switches: readonly { readonly owner: number; readonly fabric: boolean }[] = [],
	unfolded?: Foundation,
	mounts?: {
		readonly trunkPoints?: readonly Point[];
		readonly footprints?: readonly Foundation[];
		readonly fixedJacks?: ReadonlyMap<number, readonly FixedJack[]>;
		readonly frontIntakes?: ReadonlySet<number>;
		/** Seat each jack on the wall facing its peer, at the point closest to it. */
		readonly nearest?: boolean;
	},
) {
	if (!pairs.length) return [];
	const { trunkPoints, fixedJacks, footprints, frontIntakes, nearest } = mounts ?? {};
	const switchStart = coords.length - switches.length;
	// The router measures a tile in topology units. Its bends and the
	// machines share the same projection even with an odd-sized field.
	const local = (x: number, y: number) => {
		const p = camera.onPlane({ x, y }, 0);
		return { x: p.u * tileSize, y: p.v * tileSize };
	};
	const screen = (p: Point) => camera.project({ u: p.x / tileSize, v: p.y / tileSize, z: 0 });
	// Three-tile pads and four-tile platforms share a ground plane.
	// raisedCable lifts the entire run including its two jacks.
	// The distance to a wall and the room along it differ for a rectangular roof.
	const radius = (i: number, side: Side = 'right') => {
		const roof = i === unfolded?.pad ? unfolded : footprints?.[i];
		if (roof && (i === unfolded?.pad || (platforms?.has(i) && roof.depth !== undefined)))
			return pitch * (side === 'left' || side === 'right' ? roof.tiles : roof.depth ?? roof.tiles);
		if (i >= switchStart) return switches[i - switchStart].fabric ? 2 * pitch : pitch;
		return platforms?.has(i) ? nodeFootprint.tiles * pitch : tasks?.has(i) ? taskFootprint.tiles * pitch : machineRadius;
	};
	const along = (i: number, side: Side) => radius(i, side === 'right' || side === 'left' ? 'top' : 'left');
	const centres = coords.map(({ x, y }) => local(x, y - groundOffset));
	const boundsFor = (i: number, inset = 0) => box(centres[i], radius(i) - inset, radius(i, 'top') - inset);
	const neighbors = coords.map((): number[] => []);
	for (const [i, j] of pairs) {
		neighbors[i].push(j);
		neighbors[j].push(i);
	}
	// Keep paired feeders above a broad bank in their own aisles all
	// the way to the jack. Preserve the router's escape around obstacles.
	const aisle = (i: number, j: number) => j === unfolded?.pad && neighbors[i].length === 1 &&
		centres[j].x > centres[i].x && centres[j].y > centres[i].y &&
		neighbors[j].some(k => (coords[k].x - coords[j].x) * (coords[i].x - coords[j].x) < 0)
		? Math.sign(coords[i].x - coords[j].x) : 0;
	// The pair of walls with the widest gap between them faces each other:
	// a lead from one to the other is the shortest run across the floor.
	const facing = (i: number, j: number): Side => {
		const du = centres[j].x - centres[i].x, dv = centres[j].y - centres[i].y;
		const gapX = Math.abs(du) - radius(i, 'right') - radius(j, 'right');
		const gapY = Math.abs(dv) - radius(i, 'top') - radius(j, 'top');
		if (gapX >= gapY) return du >= 0 ? 'right' : 'left';
		return dv >= 0 ? 'bottom' : 'top';
	};
	// Along the wall, aim at the middle of the stretch the two walls share,
	// or at the corner nearest the peer when they don't overlap.
	const closest = (i: number, j: number, side: Side) => {
		const axis = side === 'right' || side === 'left' ? 'y' : 'x';
		const a = centres[i][axis], b = centres[j][axis];
		const ra = along(i, side), rb = along(j, side);
		const lo = Math.max(a - ra, b - rb), hi = Math.min(a + ra, b + rb);
		return (lo <= hi ? (lo + hi) / 2 : b > a ? a + ra : a - ra) - a;
	};
	const preferredSide = (i: number, j: number) => {
		const a = centres[i], b = centres[j];
		const du = b.x - a.x, dv = b.y - a.y;
		const side = aisle(i, j);
		if (side) return side < 0 ? 'bottom' : 'right';
		// Seat receiving leads on the visible loading walls. A column
		// can snap sideways by one tile when the camera changes width.
		if (frontIntakes?.has(i)) return coords[j].x < coords[i].x - 2 * halfTile.x ? 'bottom' : 'right';
		if (nearest && i < switchStart && j < switchStart) return facing(i, j);
		// Facing the left and right banks separately avoids crossing their
		// leads on the longer wall of a shallow platform.
		if (i === unfolded?.pad) return pickRim(a, radius(i), b).side;
		// Corner-to-corner pads can lack room for opposing leads. Turn
		// one jack onto the adjoining wall, regardless of link direction.
		if (
			i < switchStart && i > j &&
			Math.max(Math.abs(du), Math.abs(dv)) < radius(i) + radius(j) + 2 * pitch &&
			Math.min(Math.abs(du), Math.abs(dv)) >= Math.max(radius(i), radius(j)) + pitch
		) {
			if (Math.abs(du) >= Math.abs(dv)) return dv > 0 ? 'bottom' : 'top';
			return du > 0 ? 'right' : 'left';
		}
		return pickRim(a, radius(i), b).side;
	};
	// One jack per half-tile. Reserve the switch owner's wall first.
	// Fill the wall centers before using the two outer front corners.
	const outlets = neighbors.map((peers, i) => {
		const owner = switches[i - switchStart]?.owner;
		const slots = (side: Side) => 2 * along(i, side) / pitch - 1;
		const ports = new Map<number, Side>();
		const used = { left: 0, right: 0, top: 0, bottom: 0 };
		for (const { peer, port } of fixedJacks?.get(i) ?? []) {
			if (!peers.includes(peer)) continue;
			ports.set(peer, port.side);
			used[port.side]++;
		}
		peers.sort((a, b) => Number(b === owner) - Number(a === owner) || a - b);
		for (const j of peers) {
			if (ports.has(j)) continue;
			const side = preferredSide(i, j);
			if (used[side] < slots(side)) {
				ports.set(j, side);
				used[side]++;
			}
		}
		for (const j of peers) {
			if (ports.has(j)) continue;
			const a = centres[i], b = centres[j];
			const score = { left: a.x - b.x, right: b.x - a.x, top: a.y - b.y, bottom: b.y - a.y };
			let free = rimSides.filter(s => used[s] < slots(s));
			if (!free.length && i >= switchStart)
				free = rimSides.filter(s => (s === 'bottom' || s === 'right') && used[s] < 2);
			const side = free.sort((u, v) => score[v] - score[u])[0] ?? preferredSide(i, j);
			ports.set(j, side);
			used[side]++;
		}
		return ports;
	});
	const jack = (i: number, j: number) => {
		const a = centres[i];
		const side = outlets[i].get(j)!;
		const peers = neighbors[i].filter((k) => outlets[i].get(k) === side);
		const axis = side === 'right' || side === 'left' ? 'y' : 'x';
		const owner = switches[i - switchStart]?.owner;
		peers.sort((u, v) => Number(u === owner) - Number(v === owner) || centres[u][axis] - centres[v][axis] || u - v);
		// Ordinary machines leave a half-tile clear at each corner.
		// Switches can use the two ends of the front rim for extra leads.
		const span = peers.length - 1;
		const wallReach = along(i, side) / pitch - 1;
		const reach = i >= switchStart && !switches[i - switchStart].fabric ? span : Math.min(span, wallReach);
		// On a short front wall, the middle and outer slots leave the
		// controls below clear. Only use the inner corner when necessary.
		const front = !platforms?.has(i) && (side === 'bottom' || side === 'right');
		const loading = front && frontIntakes?.has(i);
		// Keep the fiber off the storage cabinet’s left-hand lift.
		// The connector belongs on the free end of the wall.
		const inlet = receivers?.[i] && side === 'bottom' && span < 2;
		// A deep lead comes around the nearby machines. Give it the front
		// socket so it doesn't cross a shallower lead at the loading wall.
		// Closest seats keep the peers' order and stay a half-tile apart.
		const seats = nearest && i < switchStart && span < 2 * wallReach + 1 ? peers.map(k => closest(i, k, side)) : undefined;
		if (seats) {
			const limit = wallReach * pitch;
			for (let k = 0; k < seats.length; k++) {
				seats[k] = Math.max(-limit, Math.min(limit, pitch * Math.round(seats[k] / pitch)));
				if (k) seats[k] = Math.max(seats[k], seats[k - 1] + pitch);
			}
			for (let k = seats.length - 1; k >= 0; k--)
				seats[k] = Math.min(seats[k], k === seats.length - 1 ? limit : seats[k + 1] - pitch);
		}
		const jackOffset = (slot: number) => seats ? seats[slot] : loading
			? pitch * (span ? wallReach - Math.round((2 * wallReach * slot) / span) : -1)
			: inlet
			? pitch * (1 + slot)
			: front && span <= reach
			? pitch * (slot - span)
			: span
				? pitch * (Math.round((2 * reach * slot) / span) - reach)
				: 0;
		const slot = peers.indexOf(j);
		const indexed = fixedJacks?.get(i)?.filter(({ peer, port }) => port.side === side && peers.includes(peer));
		const fixed = indexed?.find(entry => entry.peer === j)?.port;
		let offset = jackOffset(slot);
		// Keep every physical contact tied to its own lead. A regular
		// jack displaced by a fixed contact can use its vacated slot.
		if (!fixed && indexed?.some(entry => entry.port.offset === offset)) {
			const reserved = new Set(indexed.map(entry => entry.port.offset));
			const expected = peers.map((_, index) => jackOffset(index));
			const regular = peers.map(peer => !indexed.some(entry => entry.peer === peer));
			const occupied = new Set([...reserved, ...expected.filter((_, index) => regular[index])]);
			const available = expected.filter(value => !occupied.has(value));
			const displaced = expected.slice(0, slot).filter((value, index) => regular[index] && reserved.has(value)).length;
			offset = available[displaced] ?? offset;
		}
		const port = fixed ?? { side, offset };
		// Rounding the first corner immediately would put the curved
		// strand back under the receiver. Stay straight past the tray lip.
		let length = inlet && !seats ? (4 - slot) * pitch : pitch;
		let lead = rimPoint(a, radius(i, side) + length, port, along(i, side));
		while (length > pitch && (!inside(screen(lead)) ||
			centres.some((_, k) => k !== i && pointInside(lead, boundsFor(k), pitch)))) {
			length -= pitch;
			lead = rimPoint(a, radius(i, side) + length, port, along(i, side));
		}
		return {
			side: port.side,
			base: rimPoint(a, radius(i, side), port, along(i, side)),
			lead,
		};
	};
	const inside = ({ x, y }: Point) => x >= 16 && x <= width - 16 && y >= 24 && y <= height - 20;
	// Allow tight routes to approach the more compact labels on wide floors.
	const compact = switchStart <= 12;
	// The nameplate and switch row start 37px below an ordinary pad.
	// Cover their projected rectangle with overlapping deck diamonds.
	// Include both endpoints, where a returning loop can hide the pulse.
	// Keep the outer columns a half-step inside the nominal quarter-width
	// aisle. The lower button row needs extra clearance on dense screens.
	const reach = Math.min(54, Math.max(36, width / 8 - 12));
	const bottom = Math.min(126, Math.max(104, 37 + width / 6));
	// A yard uses the aisle for a trunk instead of nameplates. Reserve
	// its centreline so that fibers cross it without riding along it.
	const aprons = trunkPoints ? trunkPoints.map(p => box(local(p.x, p.y), pitch / 3)) : coords.flatMap(({ x, y }, i) => {
		if (unfolded || platforms?.has(i) || i >= switchStart) return [];
		if (!compact) {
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
	// After the hard apron pass, let a short run pass a label rather
	// than tracing its silhouette with a staircase of elbows.
	const lanes = aisles(bounds, aprons, compact && !trunkPoints ? 3 : 10);
	// A jack's short straight lead cannot move. Reserve these first so
	// through traffic never consumes the last slot beside a connector.
	const ends = pairs.map(([i, j]) => {
		const src = jack(i, j), dest = jack(j, i);
		lanes.reserve(src.base, src.lead);
		lanes.reserve(dest.base, dest.lead);
		return { src, dest };
	});
	function routePair(index: number) {
		const [i, j] = pairs[index];
		const { src, dest } = ends[index];
		// Both leads extend at least one half-tile outside the apron.
		// Keep a crowded run from curling back under its own machine.
		const endpoints = [boundsFor(i), boundsFor(j)];
		const obstacles: Footprint[] = [];
		const pads: Footprint[] = [];
		const rims: Footprint[] = [];
		const labels: Footprint[] = [];
		for (const k of centres.keys()) {
			if (k === i || k === j) continue;
			pads.push(boundsFor(k));
			rims.push(boundsFor(k, pitch));
			if (k >= switchStart || trunkPoints) continue;
			// A cable behind the nameplate of an intervening host appears to
			// terminate on it. Reserve its apron on the first routing attempt.
			if (!unfolded && platforms?.has(k)) {
				for (let x = -64; x <= 112; x += 44)
					labels.push(box(local(coords[k].x + x, coords[k].y + 79), 39));
			}
			// Keep clear of the hood, including the router's own half-tile
			// margin. A wider exclusion seals the aisle beside a switch.
			obstacles.push(box(local(coords[k].x, coords[k].y - 81), compact || tasks?.has(k) ? 37 : radius(k)));
		}
		// Favor the aisle between the two machines so paired runs don't
		// cross and recross. Long vertical spans need room to turn.
		const left = Math.min(coords[i].x, coords[j].x),
			right = Math.max(coords[i].x, coords[j].x);
		const slack = Math.max(0, Math.abs(coords[i].y - coords[j].y) * floorAspectRatio - (right - left));
		const side = aisle(i, j);
		// Keep diverging branches in their own half of the aisle. With
		// equal-length paths a long first leg can otherwise cross its twin.
		const fork = neighbors[i].length >= 3 || neighbors[j].length >= 3;
		const dx = dest.lead.x - src.lead.x, dy = dest.lead.y - src.lead.y;
		const span = Math.max(pitch, Math.hypot(dx, dy));
		const cost = (a: Point, b: Point) => {
			const q = screen(a);
			if (side && (q.x - coords[j].x) * side < pitch) return 100 + lanes.cost(a, b);
			// Leave room for a complete deck tile outside each elbow.
			// A tight jack can still use its only available exit.
			const border = Math.min(q.x, width - q.x) < taskFootprint.halfWidth;
			const drift = fork ? Math.abs((a.x - src.lead.x) * dy - (a.y - src.lead.y) * dx) / span : 0;
			return lanes.cost(a, b) + Math.max(0, drift / pitch - 2) * 0.06
				+ (!inside(q) ? 25 : border ? 12 : q.x < left - slack || q.x > right + slack ? 3 : 0);
		};
		const machines = pads.concat(obstacles);
		const candidates = [machines, pads];
		if (labels.length) candidates.unshift(machines.concat(labels));
		if (compact && !trunkPoints && aprons.length) {
			candidates.unshift(machines.concat(aprons));
			if (labels.length) candidates.unshift(machines.concat(labels, aprons));
		}
		// A narrow crop can leave only a half-tile aisle beside the wall.
		// Let the run share that aisle before crossing another pad.
		candidates.push(rims, []);
		for (const places of candidates) {
			const path = routeAround(src.lead, src.side, dest.lead, dest.side, endpoints.concat(places), {
				bounds,
				originX: 0,
				originY: 0,
				pitch,
				// Prefer fewer elbows when following many strands at once.
				bend: (compact ? 20 : 18) * pitch,
				congested: places === rims
					? (a, b) => lanes.cost(a, b, true) + (!inside(screen(a)) || !inside(screen(b)) ? 8 : 0)
					: cost,
			});
			if (!path) continue;
			const route = [src.base, ...path, dest.base];
			const result = tidy(route);
			// A crowded control strip can send a lead all the way behind
			// its source. Try the soft apron penalty before accepting a loop.
			if (result.length > 6 && places.length > machines.length) continue;
			if (result.every((p) => inside(screen(p)))) {
				for (let k = 1; k < path.length; k++) lanes.reserve(path[k - 1], path[k]);
				return result;
			}
		}
		// The two sockets can face a deck edge with no room to run a lead.
		// Try one elbow along either axis before splitting a boundary run.
		const a = src.base, b = dest.base;
		const limit = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / tileSize));
		const path = [a];
		for (let count = 1; count <= limit; count++) {
			path.length = 1;
			for (let k = 1; k <= count; k++) {
				const x = a.x + pitch * Math.round(((b.x - a.x) * k) / (pitch * count)),
					y = a.y + pitch * Math.round(((b.y - a.y) * k) / (pitch * count));
				const e = path[path.length - 1];
				path.push(inside(screen({ x, y: e.y })) ? { x, y: e.y } : { x: e.x, y }, { x, y });
			}
			if (path.every(p => inside(screen(p)))) break;
		}
		return tidy(path);
	}
	// Receipt order can change when a worker picks a different queue.
	// Reserve the same physical strands regardless of who spoke first.
	const order = pairs.map((_, n) => n).sort((a, b) => pairs[a][0] - pairs[b][0] || pairs[a][1] - pairs[b][1]);
	const routes: Point[][] = [];
	for (const k of order) routes[k] = routePair(k);
	return routes.map((path) => path.map(screen));
}
