import { describe, expect, it } from 'vitest';
import { link, place, publishingStarter } from '../../../factory/topology';
import { makeCapacity, makeFloor, makeTrace } from './floor';

/** An app that reaches its database only through a pooler. */
function pooled() {
	const board = publishingStarter(false);
	const pooler = place(board, 'pooler', 500, 60)!;
	board.links = board.links.filter(([from, to]) => !(from === 'app1' && to === 'db1'));
	link(board, board.nodes[1], pooler);
	link(board, pooler, board.nodes[2]);
	return { board, pooler, floor: makeFloor(board) };
}

describe('PoolerStation', () => {
	it('carries a query on to the store chosen at the caller, on its own connection', () => {
		const { floor, pooler } = pooled();
		const trace = floor.request();
		expect(trace.ok).toBe(true);
		expect(floor.hops.map(hop => hop.role)).toEqual(['web', 'pool', 'store']);
		expect(floor.hops[1]).toMatchObject({ node: pooler.id, store: 'db1' });
		expect(floor.hops[2]).toMatchObject({ node: 'db1', via: pooler.id });
	});

	it('takes no time of its own', () => {
		const { floor, pooler } = pooled();
		const granted = floor.stations.admit(makeTrace(), pooler, 7, { node: pooler.id, role: 'pool', store: 'db1', reason: 'Read configured writer' },
			makeCapacity().capacity);
		expect(granted).toEqual({ start: 7, end: 7, waiting: 0 });
	});

	it('rejects a query whose store it is no longer cabled to', () => {
		const { floor, pooler } = pooled();
		const trace = makeTrace();
		floor.stations.dispatch(3, { kind: 'processed', trace, hop: { node: pooler.id, role: 'pool', store: 'db9', reason: 'Read configured writer' } });
		floor.run();
		expect(trace.ok).toBe(false);
		expect(trace.failure).toBe(pooler.label + ' lost its connection to the database.');
	});

	it('passes a flushed edit on toward its database', () => {
		const board = publishingStarter(true);
		const cache = board.nodes.find(n => n.kind === 'cache')!;
		cache.cacheWrites = 'behind';
		const pooler = place(board, 'pooler', 600, 300)!;
		board.links = board.links.filter(([from, to]) => !(from === cache.id && to === 'db1'));
		link(board, cache, pooler);
		link(board, pooler, board.nodes[2]);
		const floor = makeFloor(board);
		expect(floor.request('edit')).toMatchObject({ ok: true, committed: true, version: 2 });
		expect(floor.records.read(floor.machine('db1'), 0)?.version).toBe(1);
		floor.stations.wake(1000);
		floor.run();
		expect(floor.records.read(floor.machine('db1'), 0)?.version).toBe(2);
		expect(floor.buffer(cache.id).size).toBe(0);
	});
});
