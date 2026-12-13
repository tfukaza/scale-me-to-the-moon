import { describe, expect, it } from 'vitest';
import { cableDrop, cablesUnder, dropOnCable, linksAfterDrop } from '../cable-drop';
import { cablePaths, project } from '../isometric';
import { deckBounds, identifyInstallations, place, type Board, type Connection, type Machine } from '../topology';

const machine = (id: string, kind: Machine['kind'], x: number, y: number): Machine =>
	({ id, kind, label: id, x, y, level: 1 });

function floor(links: Connection[] = [['clients', 'app1'], ['app1', 'db1']]): Board {
	const board: Board = {
		nodes: [machine('clients', 'client', 80, 304), machine('app1', 'app', 240, 304), machine('db1', 'primary', 624, 304)],
		links, squareDeck: true, deckLength: 896, authorPrimary: true, replicaShare: 0,
	};
	identifyInstallations(board);
	return board;
}
const pathsOf = (board: Board) => cablePaths(board.links, new Map(board.nodes.map(node => [node.id, node])), deckBounds(board));
const pairs = (board: Board) => board.links.map(([from, to]) => from + '>' + to);

describe('cablesUnder', () => {
	it('finds the cable a footprint sits on and ignores one it only stands beside', () => {
		const paths = pathsOf(floor());
		expect(cablesUnder(paths, { x: 432, y: 304 })).toEqual(['app1>db1']);
		expect(cablesUnder(paths, { x: 432, y: 336 })).toEqual(['app1>db1']);
		expect(cablesUnder(paths, { x: 432, y: 368 })).toEqual([]);
	});

	it('lists the cable nearest the middle of the footprint first', () => {
		// Runs are given in floor space and projected the way the floor draws them.
		const run = (y: number) => [{ x: 0, y }, { x: 200, y }].map(project);
		const paths = new Map([['far', run(130)], ['near', run(108)], ['away', run(190)]]);
		expect(cablesUnder(paths, { x: 100, y: 100 })).toEqual(['near', 'far']);
		expect(cablesUnder(paths, { x: 260, y: 108 })).toEqual([]);
	});
});

describe('linksAfterDrop', () => {
	const cable: Connection = ['app1', 'db1', 'wire-2', undefined, { app1: { side: 'bottom', offset: 8 }, db1: { side: 'top', offset: 0 } }];
	const links: Connection[] = [['clients', 'app1', 'wire-1'], cable, ['app1', 'db2', 'wire-3']];

	it('cuts the cable in place and keeps each chosen face on the half that still reaches it', () => {
		expect(linksAfterDrop(links, 'pool1', cable, 'cut')).toEqual([
			['clients', 'app1', 'wire-1'],
			['app1', 'pool1', undefined, undefined, { app1: { side: 'bottom', offset: 8 } }],
			['pool1', 'db1', undefined, undefined, { db1: { side: 'top', offset: 0 } }],
			['app1', 'db2', 'wire-3'],
		]);
	});

	it('leaves the cable for a tap and a branch', () => {
		expect(linksAfterDrop(links, 'cache1', cable, 'tap').slice(3)).toEqual([['app1', 'cache1'], ['cache1', 'db1']]);
		expect(linksAfterDrop(links, 'cache1', cable, 'branch').slice(3)).toEqual([['app1', 'cache1']]);
		expect(linksAfterDrop(links, 'cache1', cable, 'branch')[1]).toBe(cable);
	});
});

describe('cableDrop', () => {
	it('lets a relay take the cable over', () => {
		const board = floor();
		expect(cableDrop(board, { kind: 'balance' }, board.links[0])).toBe('cut');
		expect(cableDrop(board, { kind: 'router' }, board.links[0])).toBe('cut');
		expect(cableDrop(board, { kind: 'pooler' }, board.links[1])).toBe('cut');
	});

	it('puts a cache beside the cable, because edits still travel it', () => {
		const board = floor();
		expect(cableDrop(board, { kind: 'cache' }, board.links[1])).toBe('tap');
		expect(cableDrop(board, { kind: 'cache', cacheMode: 'cache-aside' }, board.links[1])).toBe('branch');
	});

	it('leaves the cable alone for a machine that cannot relay it', () => {
		const board = floor();
		expect(cableDrop(board, { kind: 'app' }, board.links[0])).toBeUndefined();
		expect(cableDrop(board, { kind: 'primary' }, board.links[1])).toBeUndefined();
		expect(cableDrop(board, { kind: 'balance' }, board.links[1])).toBeUndefined();
		expect(cableDrop(board, { kind: 'pooler' }, board.links[0])).toBeUndefined();
	});

	it('leaves a machine that is already cabled as the player wired it', () => {
		const board = floor();
		const pool = place(board, 'pooler', 432, 112)!;
		expect(cableDrop(board, pool, board.links[1])).toBe('cut');
		board.links.push([pool.id, 'db1', 'wire-9']);
		expect(cableDrop(board, pool, board.links[1])).toBeUndefined();
	});

	it('keeps a cable that carries a reply rule', () => {
		const board = floor();
		board.links[0][3] = 'block';
		expect(cableDrop(board, { kind: 'balance' }, board.links[0])).toBeUndefined();
	});
});

describe('dropOnCable', () => {
	it('cuts a load balancer into the public cable', () => {
		const board = floor();
		const balancer = place(board, 'balance', 160, 304)!;
		expect(dropOnCable(board, balancer, board.links[0])).toBe('cut');
		expect(pairs(board)).toEqual(['clients>' + balancer.id, balancer.id + '>app1', 'app1>db1']);
		expect(new Set(board.links.map(link => link[2])).size).toBe(3);
		expect(board.links.every(link => link[2])).toBe(true);
	});

	it('cables a cache to both ends and gives it a database to write to', () => {
		const board = floor();
		const cache = place(board, 'cache', 432, 304)!;
		expect(dropOnCable(board, cache, board.links[1])).toBe('tap');
		expect(pairs(board)).toEqual(['clients>app1', 'app1>db1', 'app1>' + cache.id, cache.id + '>db1']);
		expect(cache.writerId).toBe('db1');
	});

	it('changes nothing when the machine cannot join', () => {
		const board = floor();
		const before = JSON.stringify(board.links);
		const app = place(board, 'app', 432, 304)!;
		expect(dropOnCable(board, app, board.links[1])).toBeUndefined();
		expect(JSON.stringify(board.links)).toBe(before);
	});

	it('routes both halves into the machine that cut the cable', () => {
		const board = floor();
		const pool = place(board, 'pooler', 432, 304)!;
		dropOnCable(board, pool, board.links[1]);
		const paths = pathsOf(board);
		expect([...paths.keys()].sort()).toEqual(['app1>' + pool.id, 'clients>app1', pool.id + '>db1'].sort());
	});
});
