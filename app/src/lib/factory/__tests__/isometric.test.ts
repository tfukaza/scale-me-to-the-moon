import { cableColors } from '../cable-colors';
import { describe, expect, it } from 'vitest';
import { boardPoint, cablePaths, clampPlacement, cablePorts, socketRadius, project, unproject, pickRim, rimPoint, rimSides } from '../isometric';
import { copyBoard, deckBounds, extensionLength, fiberMount, link, machineRadius, setReplyBlock, tileSize, moveMachine, place, restoreBoardLayout, starter, type Machine } from '../topology';

const machine = (id: string, x: number, y: number): Machine => ({ id, x, y, kind: 'app', label: id, level: 1 });

describe('isometric factory floor', () => {
	it('preserves saved board positions through projection and pointer picking', () => {
		const board = starter();
		const saved = copyBoard(board);
		for (const n of board.nodes) {
			const projected = project(n);
			for (const scale of [0.32, 1, 2.5]) {
				const bounds = { x: -48, y: 114 };
				const client = { x: bounds.x + projected.x * scale, y: bounds.y + projected.y * scale };
				const p = boardPoint(client, bounds, scale);
				expect(p.x).toBeCloseTo(n.x);
				expect(p.y).toBeCloseTo(n.y);
			}
		}
		expect(board).toEqual(saved);
	});

	it('connects footprint ports and routes every segment along a floor axis', () => {
		const a = machine('a', 300, 150), b = machine('b', 680, 96);
		const nodes = new Map([[a.id, a], [b.id, b]]);
		for (const [from, to] of [
			[a, b],
			[b, a],
		]) {
			const id = from.id + '>' + to.id;
			const path = cablePaths([[from.id, to.id]], nodes, deckBounds(starter())).get(id)!;
			const sign = Math.sign(to.x - from.x);
			expect(path[0]).toEqual(project({ x: from.x + socketRadius(from) * sign, y: from.y }));
			expect(path.at(-1)).toEqual(project({ x: to.x - socketRadius(to) * sign, y: to.y }));
			const board = path.map(unproject);
			for (let i = 1; i < board.length; i++) {
				expect(
					Math.min(Math.abs(board[i].x - board[i - 1].x), Math.abs(board[i].y - board[i - 1].y)),
				).toBeCloseTo(0);
			}
		}
	});
});

function expectSeparated(paths: ReadonlyMap<string, { x: number; y: number }[]>) {
	const segments = Array.from(paths, ([id, path]) => {
		const points = path.map(unproject);
		return points.slice(1).map((b, i) => {
			const a = points[i];
			const horizontal = Math.abs(a.y - b.y) < 0.001;
			if (!horizontal) expect(a.x).toBeCloseTo(b.x);
			const [start, end] = (horizontal ? [a.x, b.x] : [a.y, b.y]).sort((m, n) => m - n);
			return { id, horizontal, start, end, lane: horizontal ? a.y : a.x };
		});
	}).flat();
	for (const a of segments) {
		for (const b of segments) {
			if (a.id !== b.id && a.horizontal === b.horizontal && a.start < b.end - 0.001 && b.start < a.end - 0.001)
				expect(Math.abs(a.lane - b.lane)).toBeGreaterThanOrEqual(13.999);
		}
	}
}

it('keeps six cables on separate tracks all the way into the same device', () => {
	const board = starter();
	const target = machine('target', 464, 176);
	const peers = [16, 48, 80, 272, 304, 336].map(y => machine('peer-' + y, 144, y));
	const nodes = new Map([target, ...peers].map(node => [node.id, node]));
	const paths = cablePaths(peers.map(node => [node.id, target.id]), nodes, deckBounds(board));
	expect(paths.size).toBe(peers.length);
	expectSeparated(paths);
	const sockets = [...paths.values()].map(path => unproject(path.at(-1)!).y);
	for (let i = 1; i < sockets.length; i++) expect(sockets[i] - sockets[i - 1]).toBeCloseTo(14);
});

it('takes a cable around unrelated devices standing in its row', () => {
	const machines = [machine('a', 112, 144), machine('b', 752, 144), machine('c', 208, 144), machine('d', 624, 144)];
	const nodes = new Map(machines.map(node => [node.id, node]));
	const paths = cablePaths([['a', 'b'], ['c', 'd']], nodes, deckBounds(starter()));
	expectSeparated(paths);
	const run = paths.get('a>b')!.map(unproject);
	for (const blocker of [machines[2], machines[3]]) {
		for (let i = 1; i < run.length; i++) {
			const inside = Math.max(run[i - 1].x, run[i].x) > blocker.x - machineRadius + 0.001 && Math.min(run[i - 1].x, run[i].x) < blocker.x + machineRadius - 0.001 &&
				Math.max(run[i - 1].y, run[i].y) > blocker.y - machineRadius + 0.001 && Math.min(run[i - 1].y, run[i].y) < blocker.y + machineRadius - 0.001;
			expect(inside).toBe(false);
		}
	}
});

it('fans out load balancer sockets and extends only the far end on installation', () => {
	const board = starter();
	const nodes = new Map(board.nodes.map(n => [n.id, n]));
	const ports = cablePorts(board.links, nodes);
	expect(ports.get('lb1>app1:out')!.offset).toBeLessThan(ports.get('lb1>app2:out')!.offset);
	const original = deckBounds(board);
	place(board, 'app', original.width + 64, 100);
	expect(deckBounds(board)).toEqual({ ...original, width: original.width + extensionLength });
	expect(nodes.get('clients')).toMatchObject(fiberMount);
});

it('uses the same tile centers for previews, placement, movement and restored layouts', () => {
	for (const squareDeck of [false, true]) {
		const board = starter();
		board.squareDeck = squareDeck;
		const bounds = deckBounds(board);
		const p = { x: 117, y: bounds.y + 231 };
		const preview = clampPlacement(p, bounds);
		expect(preview).toEqual({ x: 112, y: bounds.y + 240 });
		const machine = place(board, 'cache', p.x, p.y)!;
		expect(machine).toMatchObject(preview);
		moveMachine(machine, 155, bounds.y + 205, bounds.y);
		expect(machine).toMatchObject({ x: 144, y: bounds.y + 208 });
		Object.assign(machine, p);
		restoreBoardLayout(board);
		expect(machine).toMatchObject(preview);
		expect(board.nodes[0]).toMatchObject(fiberMount);
	}
});

it('projects a whole tile to the same integer pixel steps everywhere on both decks', () => {
	for (const squareDeck of [false, true]) {
		const bounds = deckBounds({ ...starter(), squareDeck });
		for (let x = machineRadius; x < bounds.width; x += tileSize) {
			const p = { x, y: bounds.y + machineRadius };
			const center = project(p);
			for (const [dx, dy, sx] of [[tileSize, 0, 24], [0, tileSize, -24]]) {
				const next = project({ x: p.x + dx, y: p.y + dy });
				expect(next.x - center.x).toBe(sx);
				expect(next.y - center.y).toBe(14);
			}
			expect((p.x - machineRadius) % tileSize).toBe(0);
			expect((p.y - bounds.y + machineRadius) % tileSize).toBe(0);
		}
	}
});

it('keeps the grabbed rim through normalization, board moves, save/load and reply policy changes', () => {
	for (const side of rimSides) {
		const board = starter();
		const fiber = board.nodes[0], server = board.nodes[2];
		const port = { side, offset: 24 };
		const picked = rimPoint(server, machineRadius, port);
		const grip = pickRim(server, machineRadius, unproject(project(picked)));
		expect(grip).toEqual(port);
		const fiberPort = { side: 'right', offset: 0 } as const;
		expect(link(board, server, fiber, undefined, { [server.id]: grip, [fiber.id]: fiberPort })).toBe(true);
		const wire = board.links.at(-1)!;
		expect(wire.slice(0, 2)).toEqual([fiber.id, server.id]);
		setReplyBlock(board, wire[2]!, true);
		setReplyBlock(board, wire[2]!, false);
		moveMachine(server, server.x + tileSize, server.y);
		const restored = copyBoard(board);
		const nodes = new Map(restored.nodes.map(n => [n.id, n]));
		const path = cablePaths(restored.links, nodes, deckBounds(restored)).get(fiber.id + '>' + server.id)!;
		expect(path[0]).toEqual(project(rimPoint(fiber, socketRadius(fiber), fiberPort)));
		expect(path.at(-1)).toEqual(project(rimPoint(server, socketRadius(server), port)));
	}
});

it('spills crowded sockets onto adjacent faces while preserving an explicitly chosen face', () => {
	const hub = machine('hub', 200, 200);
	const peers = Array.from({ length: 9 }, (_, i) => machine(String(i), 800, 120 + i * 16));
	const nodes = new Map([hub, ...peers].map(n => [n.id, n]));
	const links: ReturnType<typeof starter>['links'] = peers.map(p => [hub.id, p.id]);
	links[0][4] = { hub: { side: 'right', offset: 0 } };
	const ports = cablePorts(links, nodes);
	const starts = peers.map(p => ports.get('hub>' + p.id + ':out')!);
	expect(starts[0]).toEqual({ side: 'right', offset: 0 });
	expect(new Set(starts.map(p => p.side)).size).toBeGreaterThan(1);
	expect(new Set(starts.map(p => p.side + p.offset)).size).toBe(starts.length);
});

it('assigns distinct, repeatable jackets at a five-way junction', () => {
	const paths = new Map(Array.from({ length: 5 }, (_, i) =>
		['hub>' + i, [project({ x: 0, y: i * 14 }), project({ x: 200, y: i * 14 })]] as const));
	const colors = cableColors(paths);
	expect(new Set(colors.values()).size).toBe(5);
	expect(cableColors(new Map([...paths].reverse()))).toEqual(colors);
});
