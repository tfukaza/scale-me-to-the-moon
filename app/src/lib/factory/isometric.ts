import { computeSimplePath, type Point } from '$lib/game/polyline';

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
		x: Math.max(margin, Math.min(tileCenter(bounds.width - margin), tileCenter(p.x))),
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

// Put the cable mouth on the exposed mounting strip. The compact fiber
// head fills its single tile and takes its connector on the outside lip.
export function socketRadius(node: Machine) {
	return footprintRadius(node.kind, node.art) < machineRadius
		? tileSize / 2 + 4 : footprintRadius(node.kind, node.art) - tileSize / 4;
}

export function cablePorts(links: Board['links'], nodes: ReadonlyMap<string, Machine>) {
	type End = { key: string; along: number; requested?: RimPort };
	const groups = new Map<string, { radius: number; faces: Map<RimPort['side'], End[]> }>();
	for (const [from, to, , , rims] of links) {
		const a = nodes.get(from), b = nodes.get(to);
		if (!a || !b) continue;
		for (const [node, peer] of [[a, b], [b, a]]) {
			let group = groups.get(node.id);
			if (!group) groups.set(node.id, group = { radius: socketRadius(node), faces: new Map() });
			const requested = rims?.[node.id];
			const side = requested?.side ?? pickRim(node, group.radius, peer).side;
			let ends = group.faces.get(side);
			if (!ends) group.faces.set(side, ends = []);
			ends.push({ key: from + '>' + to + (node === a ? ':out' : ':in'),
				along: side === 'right' || side === 'left' ? peer.y : peer.x, requested });
		}
	}
	const ports = new Map<string, RimPort>();
	for (const { radius, faces } of groups.values()) {
		const limit = radius - 5;
		const capacity = Math.floor(2 * limit / cableSpacing) + 1;
		for (const side of rimSides) {
			const ends = faces.get(side);
			if (!ends) continue;
			ends.sort((a,b) => a.along - b.along || a.key.localeCompare(b.key));
			while (ends.length > capacity) {
				const index = ends.map(end => !end.requested).lastIndexOf(true);
				if (index < 0) break;
				const dest = rimSides.find(other => other !== side && (faces.get(other)?.length ?? 0) < capacity &&
					Math.abs(rimSides.indexOf(other) - rimSides.indexOf(side)) !== 2);
				if (!dest) break;
				const next = faces.get(dest) ?? [];
				next.push(ends.splice(index, 1)[0]);
				faces.set(dest, next);
			}
		}
		for (const [side, ends] of faces) {
			ends.sort((a,b) => Number(!!b.requested) - Number(!!a.requested) || a.along - b.along || a.key.localeCompare(b.key));
			const spacing = Math.min(26, 2 * limit / Math.max(1, ends.length - 1));
			const used: number[] = [];
			for (const [i, end] of ends.entries()) {
				const ideal = end.requested?.offset ?? (i - (ends.length - 1) / 2) * spacing;
				let offset = Math.max(-limit, Math.min(limit, ideal));
				if (used.some(v => Math.abs(v - offset) < Math.min(10, spacing))) {
					let score = -Infinity;
					for (let t = -limit; t <= limit; t++) {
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

export function cablePaths(links: Board['links'], nodes: ReadonlyMap<string, Machine>, deck: ReturnType<typeof deckBounds>) {
	const ports = cablePorts(links, nodes);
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
		const start = rimPoint(a, socketRadius(a), source);
		const end = rimPoint(b, socketRadius(b), destination);
		checkSegment(start, rimPoint(a, socketRadius(a) + leadLength, source), id, true);
		checkSegment(end, rimPoint(b, socketRadius(b) + leadLength, destination), id, true);
		return [{ start, end, sign, id, source, destination }];
	});

	function route({ start, end, sign, id, source, destination }: (typeof wires)[number]) {
		const preferred = computeSimplePath(start, source.side, end, destination.side);
		const clear = (points: Point[]) => points.every((point, i) => i === 0 || checkSegment(points[i - 1], point, id));
		if (clear(preferred) || source.side !== (sign > 0 ? 'right' : 'left') ||
			destination.side !== (sign > 0 ? 'left' : 'right')) return preferred;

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
				if (checkSegment({ x: a, y }, { x: b, y }, id)) {
					return [start, { x: a, y: start.y }, { x: a, y }, { x: b, y }, { x: b, y: end.y }, end];
				}
			}
		}
		return preferred;
	}

	const paths = new Map<string, Point[]>();
	for (const wire of wires) {
		const points = route(wire);
		for (let i = 1; i < points.length; i++) checkSegment(points[i - 1], points[i], wire.id, true);
		paths.set(wire.id, points.map(project));
	}
	return paths;
}
