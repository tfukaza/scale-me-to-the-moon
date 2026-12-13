import { describe, expect, it } from 'vitest';
import { link, place, publishingStarter, starter } from '../../../factory/topology';
import type { Hop } from '../../../factory/request-path';
import { makeCapacity, makeFloor, makeTrace } from './floor';

const query = (via: string): Hop => ({ node: 'db1', role: 'store', via, reason: 'Read configured writer' });
/** A level-1 primary answers 60 queries a second on two cores, so one query holds a core for a thirtieth of a second. */
const queryMs = 1000 / 30;

function pooled(connections: { pool: number; waitMs: number }) {
	const board = publishingStarter(false);
	const pooler = place(board, 'pooler', 500, 60)!;
	pooler.connections = connections;
	link(board, board.nodes[1], pooler);
	link(board, pooler, board.nodes[2]);
	const floor = makeFloor(board);
	return { floor, pooler, db: floor.machine('db1') };
}

describe('DatabaseStation', () => {
	it('runs one query on each core and queues the rest', () => {
		const floor = makeFloor(starter('connected')), db = floor.machine('db1');
		const { capacity } = makeCapacity();
		const granted = [0, 0, 0].map(() => floor.stations.admit(makeTrace(), db, 0, query('app1'), capacity));
		expect(granted[0]).toMatchObject({ start: 0 });
		expect(granted[1]).toMatchObject({ start: 0 });
		expect(granted[2]).toMatchObject({ start: expect.closeTo(queryMs, 6), end: expect.closeTo(2 * queryMs, 6) });
		expect(capacity.opened('db1')).toBe(3);
	});

	it('makes a query wait at its caller when the caller\'s pool is full', () => {
		const { floor, pooler, db } = pooled({ pool: 1, waitMs: Infinity });
		const { capacity } = makeCapacity();
		const first = floor.stations.admit(makeTrace(), db, 0, query(pooler.id), capacity);
		const second = floor.stations.admit(makeTrace(), db, 0, query(pooler.id), capacity);
		expect(first).toMatchObject({ start: 0 });
		expect('waitsAt' in first && first.waitsAt).toBeFalsy();
		expect(second).toMatchObject({ start: expect.closeTo(queryMs, 6), waitsAt: pooler.id });
		expect(capacity.opened('db1')).toBe(1);
	});

	it('turns a query away when its caller waits longer than the pool allows', () => {
		const { floor, pooler, db } = pooled({ pool: 1, waitMs: 10 });
		const { capacity, refusals } = makeCapacity();
		floor.stations.admit(makeTrace(), db, 0, query(pooler.id), capacity);
		const second = floor.stations.admit(makeTrace(), db, 0, query(pooler.id), capacity);
		expect(second).toEqual({ failure: pooler.label + ' waited too long for a free database connection.', wait: 0 });
		expect(refusals).toEqual({ connectionRefusals: 0, poolTimeouts: 1 });
	});

	it('refuses a new connection past max_connections and counts it for that second', () => {
		const floor = makeFloor(starter('connected')), db = floor.machine('db1');
		db.maxConnections = 1;
		const { capacity, refusals, setSecond } = makeCapacity();
		setSecond(4);
		expect(floor.stations.admit(makeTrace('read', 0, 4000), db, 4000, query('app1'), capacity)).toMatchObject({ start: 4000 });
		const refused = floor.stations.admit(makeTrace('read', 0, 4000), db, 4000, query('app2'), capacity);
		expect(refused).toEqual({ failure: 'Primary database refused a new connection: too many clients already.', wait: 0 });
		expect(capacity.machine('db1').refusals).toEqual({ second: 4, count: 1 });
		expect(refusals.connectionRefusals).toBe(1);
		expect(capacity.opened('db1')).toBe(1);
	});

	it('turns a query away when it would wait past its patience', () => {
		const floor = makeFloor(starter('connected')), db = floor.machine('db1');
		const { capacity } = makeCapacity(null, 50);
		for (let i = 0; i < 4; i++) floor.stations.admit(makeTrace(), db, 0, query('app1'), capacity);
		const late = floor.stations.admit(makeTrace(), db, 0, query('app1'), capacity);
		expect(late).toEqual({ failure: 'Primary database queue is full.', wait: Math.round(2 * queryMs) });
		expect(capacity.machine('db1').rejections).toEqual({ second: 0, count: 1 });
	});

	it('slows every query once more connections are busy than it serves at full speed', () => {
		const floor = makeFloor(starter('connected')), db = floor.machine('db1');
		const { capacity } = makeCapacity(null, 10_000);
		const granted = Array.from({ length: 7 }, () => floor.stations.admit(makeTrace(), db, 0, query('app1'), capacity));
		const length = (slot: (typeof granted)[number]) => 'end' in slot ? slot.end - slot.start : NaN;
		expect(length(granted[0])).toBeCloseTo(queryMs, 6);
		// The seventh finds six busy backends, one past the five a level-1 database serves at full speed.
		expect(length(granted[6])).toBeCloseTo(queryMs * 1.05, 6);
	});

	it('halves its speed while its disk is compacting', () => {
		const floor = makeFloor(starter('connected')), db = floor.machine('db1');
		const { capacity } = makeCapacity({ kind: 'disk-pressure', seed: 1, start: 10, end: 25, target: 'db1', label: 'Primary database' });
		const slowed = floor.stations.admit(makeTrace('read', 0, 12_000), db, 12_000, query('app1'), capacity);
		expect(slowed).toMatchObject({ start: 12_000, end: expect.closeTo(12_000 + 2 * queryMs, 6) });
	});

	it('commits an edit at the primary and answers later reads with it', () => {
		const floor = makeFloor(publishingStarter(false));
		expect(floor.request('edit')).toMatchObject({ ok: true, committed: true, version: 2, dataset: 'db1' });
		expect(floor.request()).toMatchObject({ ok: true, version: 2 });
	});

	it('takes a flushed edit only at the primary it was written for', () => {
		const board = publishingStarter(true);
		const cache = board.nodes.find(n => n.kind === 'cache')!;
		cache.cacheWrites = 'behind';
		const floor = makeFloor(board), db = floor.machine('db1');
		const cable = floor.host.graph.hop(cache.id, 'db1');
		const write = { writer: 'db7', dataset: 'db7', key: 0, record: { version: 5 }, since: 0 };
		floor.stations.dispatch(1004, { kind: 'flush', write, cache: cache.id, cable });
		expect(floor.records.read(db, 0)?.version).toBe(1);
		expect(floor.buffer(cache.id).size).toBe(1);
		floor.stations.dispatch(1004, { kind: 'flush', write: { ...write, writer: 'db1', dataset: 'db1' }, cache: cache.id, cable });
		expect(floor.records.read(db, 0)?.version).toBe(5);
	});
});
