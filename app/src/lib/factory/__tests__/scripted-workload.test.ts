import { describe, expect, it } from 'vitest';
import { Factory, type ScriptedRequest } from '../engine';
import { newService } from '../service';
import type { Board, Machine, Offer } from '../topology';
import type { Trace } from '../workload';

const machine = (id: string, kind: Machine['kind'], extra: Partial<Machine> = {}): Machine =>
	({ id, kind, label: id, x: 0, y: 0, level: 1, ...extra });
function makeBoard(entries: number, eviction: 'fifo' | 'lru'): Board {
	return {
		nodes: [machine('reader', 'client'), machine('app', 'app'),
			machine('cache', 'cache', { cachePolicy: { entries, eviction, ttl: 3600 } }), machine('origin', 'primary')],
		links: [['reader', 'app'], ['app', 'cache'], ['cache', 'origin']], authorPrimary: false, replicaShare: 0,
	};
}
const quiet: Offer = { id: 'quiet', name: 'Quiet', client: '', number: '', description: '', peak: 0, hot: 0, keys: 4,
	budget: 0, reward: 0, mix: '' };
function play(script: readonly ScriptedRequest[], board = makeBoard(2, 'lru'), stepMs = 1000, untilMs = 4000) {
	const sim = new Factory(board, quiet, 7143, newService('online'), { readsPerSecond: () => 0, hot: 0, script });
	const replies: Trace[] = [];
	sim.workloadReplyObserved = trace => { replies.push(trace); };
	for (let at = stepMs; at <= untilMs; at += stepMs) sim.advanceTo(at);
	return { sim, replies };
}
const told = (replies: readonly Trace[]) => replies.map(t => [t.kind, t.key, t.start, t.ok, t.cacheLookup?.outcome, t.ms]);

describe('scripted factory workload', () => {
	it('sends exactly the scripted requests, each at its time', () => {
		const { sim, replies } = play([{ at: 250, key: 1 }, { at: 1250, key: 2 }, { at: 1500, key: 1 }, { at: 3999, key: 3 }], undefined, 1000, 5000);
		expect(replies.map(t => [t.key, t.start, t.ok])).toEqual([[1, 250, true], [2, 1250, true], [1, 1500, true], [3, 3999, true]]);
		expect(replies.map(t => t.cacheLookup?.outcome)).toEqual(['cold', 'cold', 'hit', 'cold']);
		// Nothing else is on the floor: no generated readers, no author.
		expect(new Set(sim.traffic.legs.map(leg => leg.id)).size).toBe(4);
	});

	it('sends a scripted edit as an edit', () => {
		// An edit needs a database the app is wired to.
		const board = makeBoard(2, 'lru');
		board.links.push(['app', 'origin']);
		const { replies } = play([{ at: 100, key: 0, op: 'edit' }, { at: 2000, key: 0 }], board);
		expect(replies.filter(t => t.kind === 'edit').map(t => [t.start, t.ok, t.failure])).toEqual([[100, true, undefined]]);
		expect(replies.some(t => t.kind === 'read' && t.start === 2000 && t.ok)).toBe(true);
	});

	it('gives the same replies whatever the step size', () => {
		const script = [0, 1, 0, 2, 0, 3, 1].map((key, index) => ({ at: index * 400 + 30, key }));
		const whole = told(play(script).replies);
		expect(whole).toHaveLength(7);
		for (const stepMs of [50, 125, 500]) expect(told(play(script, makeBoard(2, 'lru'), stepMs).replies), stepMs + ' ms').toEqual(whole);
	});

	it('lists a cache\'s copies in the order it would evict them', () => {
		const script = [1, 2, 1, 3].map((key, index) => ({ at: index * 1000, key }));
		const keys = (eviction: 'fifo' | 'lru', entries = 2) => play(script, makeBoard(entries, eviction)).sim.cacheKeys('cache');
		// Reading page 1 again makes it recent under LRU, so page 2 is dropped for page 3. Arrival order drops page 1.
		expect(keys('lru')).toEqual([1, 3]);
		expect(keys('fifo')).toEqual([2, 3]);
		expect(keys('lru', 3)).toEqual([2, 1, 3]);
		expect(keys('fifo', 3)).toEqual([1, 2, 3]);
		expect(play(script).sim.cacheKeys('origin')).toEqual([]);
	});

	it('continues a script from a save taken between two requests', () => {
		const script = [1, 2, 1, 3, 1].map((key, index) => ({ at: index * 700 + 10, key }));
		const whole = play(script);
		const first = new Factory(makeBoard(2, 'lru'), quiet, 7143, newService('online'), { readsPerSecond: () => 0, hot: 0, script });
		first.advanceTo(1500);
		const second = new Factory(makeBoard(2, 'lru'), quiet, 7143, newService('online'), { readsPerSecond: () => 0, hot: 0, script });
		second.restore(first.checkpoint());
		expect(second.time).toBe(1);
		const replies: Trace[] = [];
		second.workloadReplyObserved = trace => { replies.push(trace); };
		second.advanceTo(4000);
		expect(told(replies)).toEqual(told(whole.replies).slice(-replies.length));
		expect(replies.length).toBe(2);
		expect(second.cacheKeys('cache')).toEqual(whole.sim.cacheKeys('cache'));
	});
});
