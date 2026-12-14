import { computeSimplePath, type Point } from '$lib/game/polyline';
import { cableClearance, pointInside, routeAround, segmentCrosses, type Footprint } from './cable-router';

import { tileCenter, tileSize, machineRadius, footprintRadius, extensionLength, type Board, type Machine, type RimPort, type deckBounds } from './topology';

// Each floor tile advances exactly 24 by 14 native pixels on either axis.
const horizontal = 24 / tileSize;
const vertical = 14 / tileSize;
export const floorAspectRatio = vertical / horizontal;
export const rimSides = ['right', 'bottom', 'left', 'top'] as const;
export function rimPoint(center: Point, radius: number, port: RimPort): Point {
	const t = Math.max(-radius, Math.min(radius, port.offset));
	switch (port.side) {
		case 'right': return { x: center.x + radius, y: center.y + t };
		case 'left': return { x: center.x - radius, y: center.y + t };
		case 'top': return { x: center.x + t, y: center.y - radius };
		case 'bottom': return { x: center.x + t, y: center.y + radius };
	}
}

export function pickRim(center: Point, radius: number, pointer: Point, side?: RimPort['side']): RimPort {
	const dx = pointer.x - center.x, dy = pointer.y - center.y;
	side ??= Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
	const t = side === 'right' || side === 'left' ? dy : dx;
	const step = tileSize / 4;
	return { side, offset: Math.max(step - radius, Math.min(radius - step, Math.round(t / step) * step)) };
}

// Local projected edge for both the pixel stroke and its pointer target.
export function rimEdge(radius: number, side: RimPort['side']) {
	const end = (offset: number) => {
		const p = rimPoint({ x: 0, y: 0 }, radius, { side, offset });
		return { x: (p.x - p.y) * horizontal, y: (p.x + p.y) * vertical };
	};
	return [end(-radius), end(radius)] as const;
}
const origin = { x: 314, y: 92 };
const cableSpacing = 14;
const leadLength = 16;
// Cables keep off the deck's very edge, and a simple run may pass this close to a machine it does not serve.
const edgeInset = 8;
const passingGap = 6;

// Move `inner` along its segment to the edge of its own footprint.
function leave(inner: Point, outer: Point, box: Footprint) {
	if (inner.y === outer.y) inner.x = outer.x > inner.x ? Math.min(outer.x, Math.max(inner.x, box.right)) : Math.max(outer.x, Math.min(inner.x, box.left));
	else inner.y = outer.y > inner.y ? Math.min(outer.y, Math.max(inner.y, box.bottom)) : Math.max(outer.y, Math.min(inner.y, box.top));
}

// Drop repeated points and the middle of straight runs.
function tidy(points: Point[]) {
	const out: Point[] = [];
	for (const point of points) {
		const b = out[out.length - 1], a = out[out.length - 2];
		if (b && b.x === point.x && b.y === point.y) continue;
		if (a && ((a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y))) out.pop();
		out.push(point);
	}
	return out;
}
export const floorSize = { width: 1070, height: 696 };
export const suggestedCache = { x: 736, y: 69 };

export function project(p: Point): Point {
	return { x: origin.x + (p.x - p.y) * horizontal, y: origin.y + (p.x + p.y) * vertical };
}

export function unproject(p: Point): Point {
	const across = (p.x - origin.x) / horizontal;
	const down = (p.y - origin.y) / vertical;
	return { x: (down + across) / 2, y: (down - across) / 2 };
}

export function boardPoint(client: Point, bounds: Point, scale: number): Point {
	return unproject({ x: (client.x - bounds.x) / scale, y: (client.y - bounds.y) / scale });
}

export function clampPlacement(p: Point, bounds: ReturnType<typeof deckBounds>): Point {
	// Clamp tile indices, so positions at the rim stay on whole cells too.
	const margin = machineRadius;
	return {
		x: Math.max(bounds.x + margin, Math.min(tileCenter(bounds.x + bounds.width - margin, bounds.x), tileCenter(p.x, bounds.x))),
		y: Math.max(bounds.y + margin, Math.min(tileCenter(bounds.y + bounds.height - margin, bounds.y), tileCenter(p.y, bounds.y))),
	};
}

export function deckPlacement(p: Point, bounds: ReturnType<typeof deckBounds>): Point | null {
	if (p.x < 0 || p.x > bounds.width + extensionLength || p.y < bounds.y || p.y > bounds.y + bounds.height) return null;
	if (p.x <= bounds.width) return clampPlacement(p, bounds);
	return clampPlacement({ ...p, x: Math.max(p.x, bounds.width + tileSize) }, { ...bounds, width: bounds.width + extensionLength });
}

function cableSide(a: Point, b: Point) {
	return (a.x === b.x ? b.y >= a.y : b.x > a.x) ? 1 : -1;
}

// The socket is flush with the vertical wall. Its height is applied only
// after projection so the routing and drop tests stay in board coordinates.
export type CableNode = Pick<Machine, 'id' | 'kind' | 'art' | 'x' | 'y'> & {
	/** Rectangular yards are measured in board units, independently on each axis. */
	span?: { width: number; height: number };
};
export function socketRadius(node: CableNode, side: RimPort['side'] = 'right') {
	if (node.span) return (side === 'left' || side === 'right' ? node.span.width : node.span.height) / 2;
	return footprintRadius(node.kind, node.art);
}

export function footprintOf(node: CableNode): Footprint {
	const x = socketRadius(node), y = socketRadius(node, 'bottom');
	return { left: node.x - x, right: node.x + x, top: node.y - y, bottom: node.y + y };
}

function exitPoint(node: CableNode, port: RimPort, extra = cableClearance) {
	const radius = socketRadius(node, port.side) + extra;
	// An offset on the long wall can be larger than the depth of the pad.
	if (!node.span) return rimPoint(node, radius, port);
	const { side, offset } = port;
	return side === 'left' || side === 'right'
		? { x: node.x + (side === 'left' ? -radius : radius), y: node.y + offset }
		: { x: node.x + offset, y: node.y + (side === 'top' ? -radius : radius) };
}

// The compact fiber head has one jack, facing the deck.
const singleJack = (node: CableNode) => footprintRadius(node.kind, node.art) < machineRadius;
const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;

export function cablePorts(links: Board['links'], nodes: ReadonlyMap<string, CableNode>, deck?: ReturnType<typeof deckBounds>) {
	type End = { key: string; along: number; requested?: RimPort };
	const groups = new Map<string, { node: CableNode; radius: number; faces: Map<RimPort['side'], End[]> }>();
	const footprints = Array.from(nodes.values(), node => ({ node, box: footprintOf(node) }));
	// A face is walled when a cable leaving it would run straight into a neighbor or off the deck.
	const walls = new Map<string, boolean>();
	function walled(node: CableNode, side: RimPort['side']) {
		const key = node.id + ':' + side;
		let wall = walls.get(key);
		if (wall === undefined) {
			const exit = exitPoint(node, { side, offset: 0 });
			wall = (singleJack(node) && side !== 'right') || (!!deck && (exit.x < deck.x || exit.x > deck.x + deck.width || exit.y < deck.y || exit.y > deck.y + deck.height)) ||
				footprints.some(other => other.node !== node && pointInside(exit, other.box, cableClearance));
			walls.set(key, wall);
		}
		return wall;
	}
	function facing(node: CableNode, peer: Point): RimPort['side'] {
		const dx = peer.x - node.x, dy = peer.y - node.y;
		const across: RimPort['side'] = dx >= 0 ? 'right' : 'left', along: RimPort['side'] = dy >= 0 ? 'bottom' : 'top';
		const first = Math.abs(dx) >= Math.abs(dy) ? across : along, second = first === across ? along : across;
		for (const side of [first, second, opposite[second], opposite[first]]) if (!walled(node, side)) return side;
		return first;
	}
	for (const [from, to, , , rims] of links) {
		const a = nodes.get(from), b = nodes.get(to);
		if (!a || !b) continue;
		for (const [node, peer] of [[a, b], [b, a]]) {
			let group = groups.get(node.id);
			if (!group) groups.set(node.id, group = { node, radius: socketRadius(node), faces: new Map() });
			// A chosen face is kept unless nothing could leave it.
			const chosen = rims?.[node.id];
			const requested = chosen && !walled(node, chosen.side) ? chosen : undefined;
			const side = requested?.side ?? facing(node, peer);
			let ends = group.faces.get(side);
			if (!ends) group.faces.set(side, ends = []);
			ends.push({ key: from + '>' + to + (node === a ? ':out' : ':in'),
				along: side === 'right' || side === 'left' ? peer.y : peer.x, requested });
		}
	}
	const ports = new Map<string, RimPort>();
	for (const { node, radius, faces } of groups.values()) {
		// Leave the end columns free for the upright corner ties.
		const reachOf = (side: RimPort['side']) => node.span
			? Math.max(0, socketRadius(node, side === 'left' || side === 'right' ? 'bottom' : 'right') - 13)
			: radius === machineRadius ? 35 : radius - 5;
		const capacity = (side: RimPort['side']) => Math.floor(2 * reachOf(side) / (node.span ? 30 : cableSpacing)) + 1;
		for (const side of rimSides) {
			const ends = faces.get(side);
			if (!ends) continue;
			ends.sort((a,b) => a.along - b.along || a.key.localeCompare(b.key));
			while (ends.length > capacity(side)) {
				const index = ends.map(end => !end.requested).lastIndexOf(true);
				if (index < 0) break;
				const dest = rimSides.find(other => other !== side && (faces.get(other)?.length ?? 0) < capacity(other) &&
					Math.abs(rimSides.indexOf(other) - rimSides.indexOf(side)) !== 2 && !walled(node, other));
				if (!dest) break;
				const next = faces.get(dest) ?? [];
				next.push(ends.splice(index, 1)[0]);
				faces.set(dest, next);
			}
		}
		for (const [side, ends] of faces) {
			ends.sort((a,b) => Number(!!b.requested) - Number(!!a.requested) || a.along - b.along || a.key.localeCompare(b.key));
			const reach = reachOf(side);
			const spacing = Math.min(node.span ? 36 : 26, 2 * reach / Math.max(1, ends.length - 1));
			const used: number[] = [];
			for (const [i, end] of ends.entries()) {
				const ideal = end.requested?.offset ?? (i - (ends.length - 1) / 2) * spacing;
				let offset = Math.max(-reach, Math.min(reach, ideal));
				if (used.some(v => Math.abs(v - offset) < Math.min(10, spacing))) {
					let score = -Infinity;
					for (let t = -reach; t <= reach; t++) {
						const gap = Math.min(...used.map(v => Math.abs(t - v)));
						const rank = Math.min(gap, spacing, 10) * 1000 - Math.abs(t - ideal);
						if (rank > score) { score = rank; offset = t; }
					}
				}
				used.push(offset);
				ports.set(end.key, { side, offset });
			}
		}
	}
	return ports;
}

type CableSegment = { lane: number; start: number; end: number; id: string };
type Tracks = Map<number, CableSegment[]>;

export function cablePaths(links: Board['links'], nodes: ReadonlyMap<string, CableNode>, deck: ReturnType<typeof deckBounds>) {
	const ports = cablePorts(links, nodes, deck);
	const footprints = new Map(Array.from(nodes.values(), node => [node.id, footprintOf(node)] as const));
	const boxes = [...footprints.values()];
	const area = { left: deck.x + edgeInset, right: deck.x + deck.width - edgeInset, top: deck.y + edgeInset, bottom: deck.y + deck.height - edgeInset };
	const rows: Tracks = new Map();
	const columns: Tracks = new Map();

	// Perpendicular crossings are fine. Keep parallel strokes on separate tracks.
	function checkSegment(a: Point, b: Point, id: string, reserve = false) {
		if (a.x === b.x && a.y === b.y) return true;
		const horizontal = a.y === b.y;
		const tracks = horizontal ? rows : columns;
		const lane = horizontal ? a.y : a.x;
		const start = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
		const end = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
		const bucket = Math.floor(lane / cableSpacing);
		if (reserve) {
			let segments = tracks.get(bucket);
			if (!segments) tracks.set(bucket, segments = []);
			segments.push({ lane, start, end, id });
			return true;
		}
		for (let i = bucket - 1; i <= bucket + 1; i++) {
			if (tracks.get(i)?.some(segment => segment.id !== id &&
				Math.abs(segment.lane - lane) < cableSpacing - 0.001 && segment.start < end && start < segment.end)) return false;
		}
		return true;
	}
	const wires = links.flatMap(([from, to]) => {
		const a = nodes.get(from), b = nodes.get(to);
		if (!a || !b) return [];
		const id = from + '>' + to;
		const sign = cableSide(a, b);
		const source = ports.get(id + ':out')!;
		const destination = ports.get(id + ':in')!;
		const start = exitPoint(a, source, 0);
		const end = exitPoint(b, destination, 0);
		checkSegment(start, exitPoint(a, source, leadLength), id, true);
		checkSegment(end, exitPoint(b, destination, leadLength), id, true);
		return [{ a, b, start, end, sign, id, source, destination }];
	});

	// Does the run pass under a machine? Each end may only touch its own machine on the way out.
	const p = { x: 0, y: 0 }, q = { x: 0, y: 0 };
	function buried(points: Point[], from: Footprint, to: Footprint) {
		const last = points.length - 1;
		for (let i = 1; i <= last; i++) {
			for (const box of boxes) {
				p.x = points[i - 1].x; p.y = points[i - 1].y;
				q.x = points[i].x; q.y = points[i].y;
				if (box === from && i === 1) leave(p, q, box);
				if (box === to && i === last) leave(q, p, box);
				if (p.x === q.x && p.y === q.y) continue;
				if (segmentCrosses(p, q, box, box === from || box === to ? 0 : passingGap)) return true;
			}
		}
		return false;
	}

	function route({ a, b, start, end, sign, id, source, destination }: (typeof wires)[number]) {
		const preferred = computeSimplePath(start, source.side, end, destination.side);
		const from = footprints.get(a.id)!, to = footprints.get(b.id)!;
		const separate = (points: Point[]) => points.every((point, i) => i === 0 || checkSegment(points[i - 1], point, id));
		const clear = (points: Point[]) => separate(points) && !buried(points, from, to);
		const around = () => {
			const exit = exitPoint(a, source), entry = exitPoint(b, destination);
			const detour = routeAround(exit, source.side, entry, destination.side, boxes, {
				bounds: area, originX: deck.x, originY: deck.y, pitch: tileSize / 2,
				congested: (m, n) => !checkSegment(m, n, id),
			});
			return detour ? tidy([start, ...detour, end]) : preferred;
		};
		if (clear(preferred)) return preferred;
		if (source.side !== (sign > 0 ? 'right' : 'left') || destination.side !== (sign > 0 ? 'left' : 'right'))
			return buried(preferred, from, to) ? around() : preferred;

		const midX = (start.x + end.x) / 2;
		const midY = (start.y + end.y) / 2;
		const gap = sign * (end.x - start.x);
		const reach = (gap - cableSpacing) / 2;
		const lead = Math.min(leadLength, Math.max(8, reach));
		for (let step = cableSpacing; start.y !== end.y && step <= gap / 2 - lead; step += cableSpacing) {
			for (const x of [midX - step, midX + step]) {
				const bend = [start, { x, y: start.y }, { x, y: end.y }, end];
				if (clear(bend)) return bend;
			}
		}

		// A second bend lets straight cables and short runs use a different row as well.
		function bendColumn(port: Point, direction: number, y: number) {
			const limit = reach >= lead ? reach : Infinity;
			for (let run = lead; run <= limit; run += cableSpacing) {
				const x = port.x + direction * run;
				if (x < deck.x || x > deck.x + deck.width) break;
				const corner = { x, y: port.y };
				if (!checkSegment(port, corner, id)) break;
				if (checkSegment(corner, { x, y }, id)) return x;
			}
		}
		for (let step = 0; step <= deck.height; step += cableSpacing) {
			for (const y of (step === 0 ? [midY] : [midY - step, midY + step])) {
				if (y < deck.y || y > deck.y + deck.height ||
					Math.abs(y - start.y) < cableSpacing || Math.abs(y - end.y) < cableSpacing) continue;
				const a = bendColumn(start, sign, y);
				const b = bendColumn(end, -sign, y);
				if (a === undefined || b === undefined || Math.abs(a - b) < cableSpacing) continue;
				const bend = [start, { x: a, y: start.y }, { x: a, y }, { x: b, y }, { x: b, y: end.y }, end];
				if (checkSegment({ x: a, y }, { x: b, y }, id) && !buried(bend, from, to)) return bend;
			}
		}
		return buried(preferred, from, to) ? around() : preferred;
	}

	const paths = new Map<string, Point[]>();
	for (const wire of wires) {
		const points = route(wire);
		for (let i = 1; i < points.length; i++) checkSegment(points[i - 1], points[i], wire.id, true);
		paths.set(wire.id, points.map(project));
	}
	return paths;
}
