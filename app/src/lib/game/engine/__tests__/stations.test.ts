import { describe, expect, it } from 'vitest';
import { publishingStarter, starter, type Machine } from '../../../factory/topology';
import { webStation } from '../../stations';
import { makeFloor, makeTrace } from '../../stations/__tests__/floor';
import type { Station } from '../station';

/** A station that answers every request itself. */
function answering(log: string[]): Station {
	return {
		admit: (_trace, _node, at) => ({ start: at, end: at, waiting: 0 }),
		serve: (trace, node, at, _hop, k) => {
			log.push('serve ' + node.id);
			k.path.reply(trace, at);
		},
	};
}

/** The real station for `node`, recording the replies and wake-ups that reach it. */
function watching(node: Machine, log: string[], holds = false): Station {
	const station = webStation(node);
	return {
		admit: (...args) => station.admit(...args),
		serve: (...args) => station.serve(...args),
		returned: (_trace, at, _time, _reply, cable) => {
			log.push('return to ' + at.id + ' over ' + cable.from + '>' + cable.to);
			return holds;
		},
		wake: woken => { log.push('wake ' + woken.id); },
	};
}

function cached(writes?: 'behind') {
	const board = publishingStarter(true);
	const cache = board.nodes.find(n => n.kind === 'cache')!;
	cache.cacheWrites = writes;
	return { floor: makeFloor(board), cache };
}

describe('Stations', () => {
	it('hands a request to the station of the machine it reached', () => {
		const log: string[] = [];
		const app = answering(log);
		const floor = makeFloor(starter('connected'), node => node.kind === 'app' ? app : webStation(node));
		const trace = floor.request();
		expect(log).toEqual(['serve app1']);
		expect(trace.ok).toBe(true);
		expect(trace.steps.map(step => step.node)).toEqual(['lb1', 'app1']);
	});

	it('offers a returning reply to the station at the calling end of each cable', () => {
		const log: string[] = [];
		const app = answering(log);
		const floor = makeFloor(starter('connected'), node => node.kind === 'app' ? app : watching(node, log));
		floor.request();
		expect(log).toEqual(['serve app1', 'return to lb1 over lb1>app1', 'return to clients over clients>lb1']);
		expect(floor.finished).toHaveLength(1);
	});

	it('stops a reply at a station that holds it', () => {
		const log: string[] = [];
		const app = answering(log);
		const floor = makeFloor(starter('connected'), node => node.kind === 'app' ? app : watching(node, log, node.kind === 'balance'));
		floor.request();
		expect(log).toEqual(['serve app1', 'return to lb1 over lb1>app1']);
		expect(floor.finished).toHaveLength(0);
	});

	it('wakes machines in installation order', () => {
		const log: string[] = [];
		const board = starter('connected');
		const floor = makeFloor(board, node => watching(node, log));
		floor.stations.wake(1000);
		expect(log).toEqual(board.nodes.map(node => 'wake ' + node.id));
	});

	it('delivers a fill to the cache and counts its acknowledgement as a reply', () => {
		const { floor, cache } = cached();
		const cable = floor.host.graph.hop('app1', cache.id);
		const fill = { cache: cache.id, dataset: 'db1', key: 3, record: { version: 4 } };
		floor.stations.dispatch(10, { kind: 'fill', cable, fill, deadline: 100 });
		expect(floor.cache(cache.id).get('db1/3')?.record.version).toBe(4);
		floor.run();
		expect(floor.replied).toEqual(['app1>' + cache.id]);
	});

	it('drops a fill that arrives after its deadline or over a cable that was replaced', () => {
		const { floor, cache } = cached();
		const cable = floor.host.graph.hop('app1', cache.id);
		const fill = { cache: cache.id, dataset: 'db1', key: 3, record: { version: 4 } };
		floor.stations.dispatch(101, { kind: 'fill', cable, fill, deadline: 100 });
		floor.stations.dispatch(10, { kind: 'fill', cable: { ...cable, installation: 'an-earlier-cable' }, fill, deadline: 100 });
		floor.run();
		expect(floor.cache(cache.id).size).toBe(0);
		expect(floor.replied).toEqual([]);
	});

	it('returns a flushed edit nobody took to the cache that sent it', () => {
		const { floor, cache } = cached('behind');
		const write = { writer: 'db1', dataset: 'db1', key: 0, record: { version: 2 }, since: 0 };
		const cable = { ...floor.host.graph.hop(cache.id, 'db1'), installation: 'an-earlier-cable' };
		floor.stations.dispatch(1004, { kind: 'flush', write, cache: cache.id, cable });
		expect([...floor.buffer(cache.id).values()]).toEqual([write]);
		expect(floor.lost).toEqual([]);
	});

	it('loses a flushed edit nobody took when its cache is gone or without power', () => {
		const board = publishingStarter(true);
		const cache = board.nodes.find(n => n.kind === 'cache')!;
		cache.cacheWrites = 'behind';
		const floor = makeFloor(board, webStation, id => id !== cache.id);
		const write = { writer: 'db1', dataset: 'db1', key: 0, record: { version: 2 }, since: 0 };
		const cable = { ...floor.host.graph.hop(cache.id, 'db1'), installation: 'an-earlier-cable' };
		floor.stations.dispatch(1004, { kind: 'flush', write, cache: cache.id, cable });
		floor.stations.dispatch(1004, { kind: 'flush', write, cache: 'removed-cache', cable });
		expect(floor.lost).toEqual([write, write]);
		expect(floor.buffer(cache.id).size).toBe(0);
	});

	it('enters a request at a machine without a cable crossing', () => {
		const floor = makeFloor(starter('connected'));
		const trace = makeTrace();
		floor.stations.enter(trace, floor.machine('app1'), 5);
		floor.run();
		expect(trace.path?.[0]).toMatchObject({ from: 'app1', to: 'db1' });
		expect(trace.ok).toBe(true);
	});
});
