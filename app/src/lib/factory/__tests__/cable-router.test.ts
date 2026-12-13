import { describe, expect, it } from 'vitest';
import { cableClearance, routeAround, segmentCrosses, type Footprint } from '../cable-router';
import { cablePaths, cablePorts, footprintOf, unproject } from '../isometric';
import { deckBounds, footprintOccupied, machineRadius, tileCenter, tileSize, type Board, type Connection, type Machine } from '../topology';

const machine = (id: string, x: number, y: number, kind: Machine['kind'] = 'app'): Machine =>
	({ id, x, y, kind, label: id, level: 1 });
const box = (x: number, y: number, radius = 48): Footprint =>
	({ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius });
const floor = { bounds: { left: 0, right: 640, top: 0, bottom: 640 }, originX: 0, originY: 0, pitch: 16 };

function corners(points: { x: number; y: number }[]) {
	return points.length - 2;
}
function expectOrthogonal(points: { x: number; y: number }[]) {
	for (let i = 1; i < points.length; i++)
		expect(Math.min(Math.abs(points[i].x - points[i - 1].x), Math.abs(points[i].y - points[i - 1].y))).toBeCloseTo(0);
}

describe('routing a cable around footprints', () => {
	it('runs straight across open floor', () => {
		expect(routeAround({ x: 64, y: 160 }, 'right', { x: 480, y: 160 }, 'left', [], floor))
			.toEqual([{ x: 64, y: 160 }, { x: 480, y: 160 }]);
	});

	it('steps around a machine standing in the way and keeps its distance', () => {
		const blocker = box(272, 160);
		const route = routeAround({ x: 64, y: 160 }, 'right', { x: 480, y: 160 }, 'left', [blocker], floor)!;
		expectOrthogonal(route);
		expect(corners(route)).toBe(4);
		for (let i = 1; i < route.length; i++)
			expect(segmentCrosses(route[i - 1], route[i], blocker, cableClearance)).toBe(false);
		expect(route[0]).toEqual({ x: 64, y: 160 });
		expect(route.at(-1)).toEqual({ x: 480, y: 160 });
	});

	it('leaves along the chosen face before turning back', () => {
		// The cable must head right first even though its destination is to the left.
		const route = routeAround({ x: 320, y: 160 }, 'right', { x: 64, y: 320 }, 'right', [box(256, 160)], floor)!;
		expectOrthogonal(route);
		expect(route[1].x).toBeGreaterThanOrEqual(320);
		expect(route.at(-2)!.x).toBeGreaterThan(64);
	});

	it('reports a walled-in socket instead of tunnelling', () => {
		expect(routeAround({ x: 64, y: 160 }, 'right', { x: 480, y: 160 }, 'left', [box(112, 160)], floor)).toBeNull();
		// A wall across the whole floor leaves no way through either.
		const wall = { left: 200, right: 296, top: -100, bottom: 800 };
		expect(routeAround({ x: 64, y: 160 }, 'right', { x: 480, y: 160 }, 'left', [wall], floor)).toBeNull();
	});

	it('looks beyond the nearby floor when the short way is closed', () => {
		const wall = { left: 240, right: 304, top: -100, bottom: 520 };
		const route = routeAround({ x: 64, y: 96 }, 'right', { x: 480, y: 96 }, 'left', [wall], floor)!;
		expect(Math.max(...route.map(p => p.y))).toBeGreaterThanOrEqual(wall.bottom + cableClearance);
	});

	it('prefers free floor over a lane another cable already uses', () => {
		const taken = 160;
		const route = routeAround({ x: 64, y: 160 }, 'right', { x: 480, y: 160 }, 'left', [], {
			...floor, congested: (a, b) => a.y === b.y && a.y === taken && Math.min(a.x, b.x) >= 128 && Math.max(a.x, b.x) <= 400,
		})!;
		expectOrthogonal(route);
		expect(route.some(p => p.y !== taken)).toBe(true);
		// Only the short steps on and off the busy lane may touch it.
		for (let i = 1; i < route.length; i++)
			if (route[i].y === taken && route[i - 1].y === taken) expect(Math.abs(route[i].x - route[i - 1].x)).toBeLessThanOrEqual(128);
	});
});

// Deterministic layouts: machines on tile centers with at least one free tile between footprints.
function scatter(seed: number, count: number) {
	let state = seed;
	const random = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
	const board: Board = { squareDeck: true, deckLength: 896, authorPrimary: true, replicaShare: 0, links: [],
		nodes: [machine('clients', 0, 177.5, 'client')] };
	const deck = deckBounds(board);
	for (let i = 0; board.nodes.length <= count && i < 400; i++) {
		const x = tileCenter(machineRadius + random() * (deck.width - 2 * machineRadius));
		const y = tileCenter(deck.y + machineRadius + random() * (deck.height - 2 * machineRadius), deck.y);
		const spaced = { x, y };
		const crowded = board.nodes.some(n => Math.abs(n.x - x) < 2 * machineRadius + tileSize && Math.abs(n.y - y) < 2 * machineRadius + tileSize);
		if (!crowded && !footprintOccupied(board, spaced)) board.nodes.push(machine('m' + board.nodes.length, x, y));
	}
	const links: Connection[] = [];
	for (let i = 0; i < count * 2; i++) {
		const a = board.nodes[Math.floor(random() * board.nodes.length)], b = board.nodes[Math.floor(random() * board.nodes.length)];
		if (a !== b && b.kind !== 'client' && !links.some(l => (l[0] === a.id && l[1] === b.id) || (l[0] === b.id && l[1] === a.id)))
			links.push([a.id, b.id]);
	}
	board.links = links;
	return { board, deck };
}

// A cable is buried when any run enters a footprint, apart from the plug leaving its own machine.
function buriedUnder(path: { x: number; y: number }[], from: Machine, to: Machine, nodes: readonly Machine[]) {
	const points = path.map(unproject).map(p => ({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }));
	for (const node of nodes) {
		const area = footprintOf(node);
		for (let i = 1; i < points.length; i++) {
			const own = (node === from && i === 1) || (node === to && i === points.length - 1);
			if (!own && segmentCrosses(points[i - 1], points[i], area)) return node.id;
		}
	}
	return '';
}

describe('cables on a crowded floor', () => {
	it('never passes under a machine when there is floor to go around', () => {
		for (let seed = 1; seed <= 60; seed++) {
			const { board, deck } = scatter(seed, 4 + seed % 9);
			const nodes = new Map(board.nodes.map(n => [n.id, n]));
			const paths = cablePaths(board.links, nodes, deck);
			expect(paths.size).toBe(board.links.length);
			for (const [from, to] of board.links) {
				const path = paths.get(from + '>' + to)!;
				expectOrthogonal(path.map(unproject));
				expect(buriedUnder(path, nodes.get(from)!, nodes.get(to)!, board.nodes), 'seed ' + seed + ' ' + from + '>' + to).toBe('');
			}
		}
	});

	it('wraps around a machine placed between two connected machines', () => {
		const a = machine('a', 240, 177.5 + 16), b = machine('b', 560, 177.5 + 16), between = machine('between', 400, 177.5 + 16);
		const deck = deckBounds({ squareDeck: true, deckLength: 896 } as Board);
		const direct = cablePaths([['a', 'b']], new Map([a, b].map(n => [n.id, n])), deck).get('a>b')!;
		expect(direct).toHaveLength(2);
		const nodes = new Map([a, b, between].map(n => [n.id, n]));
		const wrapped = cablePaths([['a', 'b']], nodes, deck).get('a>b')!;
		expect(wrapped.length).toBeGreaterThan(2);
		expect(buriedUnder(wrapped, a, b, [a, b, between])).toBe('');
		// Both ends stay on the faces that look at each other.
		expect(wrapped[0]).toEqual(direct[0]);
		expect(wrapped.at(-1)).toEqual(direct.at(-1));
	});

	it('plugs into another face when a neighbor stands against the facing one', () => {
		const a = machine('a', 240, 193.5), neighbor = machine('n', 336, 193.5), b = machine('b', 560, 193.5);
		const nodes = new Map([a, neighbor, b].map(n => [n.id, n]));
		const deck = deckBounds({ squareDeck: true, deckLength: 896 } as Board);
		const ports = cablePorts([['a', 'b']], nodes, deck);
		expect(ports.get('a>b:out')!.side).not.toBe('right');
		const path = cablePaths([['a', 'b']], nodes, deck).get('a>b')!;
		expect(buriedUnder(path, a, b, [a, neighbor, b])).toBe('');
		// A face the player chose is honored while a cable can still leave it.
		expect(cablePorts([['a', 'b', undefined, undefined, { a: { side: 'top', offset: 0 } }]], nodes, deck).get('a>b:out')!.side).toBe('top');
		expect(cablePorts([['a', 'b', undefined, undefined, { a: { side: 'right', offset: 0 } }]], nodes, deck).get('a>b:out')!.side).not.toBe('right');
	});

	it('always brings the modem cable out of its deck-side jack', () => {
		const modem = machine('clients', 0, 177.5, 'client');
		const deck = deckBounds({ squareDeck: true, deckLength: 896 } as Board);
		for (const [x, y] of [[240, 177.5 + 16], [48, 465.5], [48, -110.5]]) {
			const peer = machine('app', x, y);
			const nodes = new Map([modem, peer].map(n => [n.id, n]));
			expect(cablePorts([['clients', 'app']], nodes, deck).get('clients>app:out')!.side).toBe('right');
			expect(buriedUnder(cablePaths([['clients', 'app']], nodes, deck).get('clients>app')!, modem, peer, [modem, peer])).toBe('');
		}
	});
});
