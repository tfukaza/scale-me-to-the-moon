import { describe, expect, it } from 'vitest';
import { library } from '../components';
import { serveMs, work, type PartBehaviour, type PartHost, type Work, type WorkSource } from '../components/component';
import { holding } from '../components/held-work';
import { BrokerQueue } from '../../game/resources/broker';
import { maxQueueWaitMs } from '../sandbox-network';

/** How long the bench takes to carry work to a part. */
const hop = 4;

/**
 * One part on a bench: its inputs are plain numbers that a test may change, the queues it takes from are given,
 * and everything it asks of its floor is written down. `run` plays the moments the part asked for, in order.
 */
function bench(kind: keyof typeof library, inputs: Record<string, number>, sources: Record<string, BrokerQueue<Work>> = {}) {
	const passed: [id: number, at: number][] = [], failed: [id: number, at: number, refused: boolean][] = [];
	const counts: Record<string, number> = {}, held: number[] = [], taken: [id: number, at: number, ms: number][] = [], given: [id: number, at: number][] = [];
	const wakes: { at: number; token: number; order: number }[] = [];
	let now = 0, spawned = 1000, asked = 0;
	/** What happens when the part says work waits: a test puts a taker here. */
	const floor = { offered: () => {} };
	const host: PartHost<string, string> = {
		get now() { return now; },
		hopMs: hop,
		read: name => inputs[name],
		source: name => sources[name],
		count: port => { counts[port] = (counts[port] ?? 0) + 1; },
		pass: (id, at) => { passed.push([id, at]); },
		fail: (id, at, refused = false) => { failed.push([id, at, refused]); },
		hold: id => { held.push(id); },
		spawn: () => spawned++,
		wake: (at, token = -1) => { wakes.push({ at, token, order: asked++ }); },
		offer: () => floor.offered(),
		take: (_source, item, at, ms) => {
			taken.push([item.id, at, ms]);
			return at + hop + ms;
		},
		give: (source: WorkSource & { settle?(item: Work): void }, item, at) => {
			source.settle?.(item);
			given.push([item.id, at]);
		},
	};
	const part: PartBehaviour<string, string> = library[kind].create(7, host);
	return {
		part, inputs, passed, failed, counts, held, taken, given, floor,
		at(time: number) { now = time; },
		arrive(id: number, at: number) { now = at; part.arrive?.(id, at); },
		/** Plays every moment the part asked for up to `until`. */
		run(until: number) {
			for (;;) {
				wakes.sort((a, b) => a.at - b.at || a.order - b.order);
				if (!wakes.length || wakes[0].at > until) break;
				const { at, token } = wakes.shift()!;
				now = at;
				part.wake?.(at, token);
			}
			now = until;
		},
	};
}
const ids = (list: readonly (readonly [number, ...unknown[]])[]) => list.map(entry => entry[0]);
const queue = (...items: Work[]) => {
	const held = new BrokerQueue<Work>(holding);
	for (const item of items) held.admit(item);
	return held;
};

describe('parts of the public edge', () => {
	it('service serves in arrival order at its rate and turns away a request that would wait too long', () => {
		const b = bench('service', { capacity: 3 });
		for (let i = 0; i < 5; i++) b.arrive(i + 1, i * 100);
		// One request takes a third of a second. The second waits 233 ms for its turn; the third would wait longer than a request may.
		expect(b.passed).toEqual([[1, 1000 / 3], [2, 2000 / 3]]);
		expect(b.failed).toEqual([[3, 200, true], [4, 300, true], [5, 400, true]]);
		b.arrive(6, 500);
		expect(b.passed.at(-1)).toEqual([6, 1000]);
	});

	it('sampleEvery starts one request of its own for every few that pass, where and when they pass', () => {
		const b = bench('sampleEvery', { per: 6 });
		for (let i = 0; i < 13; i++) {
			b.at(i * 50);
			b.part.passing?.(i * 50);
		}
		expect(b.passed).toEqual([[1000, 0], [1001, 300], [1002, 600]]);
	});

	it('resolver answers from a cohort\'s cached address and asks the authority when it has expired', () => {
		const b = bench('resolver', { authority: 1, ttl: 6 });
		for (let i = 0; i < 24; i++) b.arrive(i + 1, i);
		expect(b.passed).toHaveLength(24);
		expect(b.passed[0]).toEqual([1, serveMs]);
		// The authority is gone. A cohort whose address has not expired still resolves; the others fail.
		b.inputs.authority = 0;
		for (let i = 0; i < 24; i++) b.arrive(101 + i, 3000 + i);
		expect(b.passed).toHaveLength(36);
		expect(ids(b.failed)).toHaveLength(12);
		expect(b.part.status?.().resolvers).toEqual({ detail: '35 cache hits · 12 unanswered', up: false });
		b.part.close?.(0);
		for (let i = 0; i < 24; i++) b.arrive(201 + i, 30_000 + i);
		expect(b.passed).toHaveLength(36);
		expect(b.failed).toHaveLength(36);
		expect(b.failed.at(-1)).toEqual([224, 30_023 + serveMs, false]);
	});

	it('transit follows the isolation: the main route and its name service go together unless an authority stands outside', () => {
		const b = bench('transit', { age: -1, repair: 1, externalDns: 0, sites: 2, siteRate: 12 });
		b.part.open?.(0);
		expect([b.part.level?.('authority'), b.part.level?.('mainOnline'), b.part.phase?.()]).toEqual([1, 1, undefined]);
		b.inputs.age = 3;
		b.part.open?.(1);
		expect([b.part.level?.('authority'), b.part.level?.('mainOnline'), b.part.phase?.()]).toEqual([0, 0, 'Backbone isolated']);
		expect(b.part.status?.().transit).toEqual({ detail: 'Main transit isolated · independent transit 24 requests/s', up: true });
		b.inputs.externalDns = 1;
		b.part.open?.(2);
		expect([b.part.level?.('authority'), b.part.level?.('mainOnline')]).toEqual([1, 0]);
		// Repair access 1 ends the isolation after fourteen seconds.
		b.inputs.age = 14;
		b.part.open?.(3);
		expect([b.part.level?.('mainOnline'), b.part.phase?.()]).toEqual([1, 'Backbone restored']);
	});

	it('servingSites serves a page when a site\'s reply lands, each at its own time', () => {
		const b = bench('servingSites', { sites: 1, mainRate: 48, siteRate: 12, mainOnline: 1 });
		b.part.open?.(0);
		for (let i = 0; i < 6; i++) b.arrive(i + 1, i * 150);
		b.run(1000);
		expect(ids(b.passed)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(b.failed).toEqual([]);
		for (const [id, at] of b.passed) {
			expect(at).toBeGreaterThan((id - 1) * 150);
			expect(at).toBeLessThan((id - 1) * 150 + 150);
		}
	});

	it('servingSites fails the requests no transit path carries, and serves them over an independent site', () => {
		const cut = bench('servingSites', { sites: 0, mainRate: 48, siteRate: 12, mainOnline: 0 });
		cut.part.open?.(0);
		for (let i = 0; i < 4; i++) cut.arrive(i + 1, i * 100);
		cut.run(2000);
		expect(cut.passed).toEqual([]);
		expect(ids(cut.failed).sort()).toEqual([1, 2, 3, 4]);
		const independent = bench('servingSites', { sites: 1, mainRate: 48, siteRate: 12, mainOnline: 0 });
		independent.part.open?.(0);
		for (let i = 0; i < 4; i++) independent.arrive(i + 1, i * 100);
		independent.run(2000);
		expect(ids(independent.passed)).toEqual([1, 2, 3, 4]);
	});
});

describe('parts of storage', () => {
	it('cachedRead answers a download it holds at the edge and keeps what storage looked up', () => {
		const b = bench('cachedRead', { size: 8, hotShare: 1, hotKeys: 1, coldKeys: 256 });
		const store: Work[] = [];
		b.floor.offered = () => {
			const miss = b.part.held!.take(0);
			if (miss) store.push(miss);
		};
		// Every download asks for the one hot object. The first is a miss that storage takes at once.
		b.arrive(1, 0);
		expect(store.map(miss => miss.id)).toEqual([1]);
		expect(b.held).toEqual([]);
		expect(b.passed).toEqual([]);
		b.part.held!.settle(store[0]);
		b.part.done?.(1, 20);
		expect(b.passed).toEqual([[1, 20]]);
		b.arrive(2, 30);
		expect(b.passed.at(-1)).toEqual([2, 30 + serveMs]);
		expect(store).toHaveLength(1);
		expect(b.part.status?.().cache.detail).toBe('1 hits / 2 reads');
	});

	it('cachedRead fails a miss that no storage takes in time', () => {
		const b = bench('cachedRead', { size: 0, hotShare: 0, hotKeys: 5, coldKeys: 256 });
		b.arrive(1, 0);
		b.arrive(2, 100);
		expect(b.held).toEqual([1, 2]);
		expect(b.part.held!.depth).toBe(2);
		// Storage takes the second miss before its time is up.
		b.at(200);
		const taken = b.part.held!.take(200, miss => miss.id === 2)!;
		b.run(1000);
		expect(b.failed).toEqual([[1, maxQueueWaitMs, false]]);
		b.part.held!.settle(taken);
		b.part.done?.(2, 400);
		expect(b.passed).toEqual([[2, 400]]);
		expect(b.part.held!.depth).toBe(0);
	});

	it('cachedRead gives a download the same object whatever came before it', () => {
		const key = (first: number) => {
			const b = bench('cachedRead', { size: 0, hotShare: 0.5, hotKeys: 5, coldKeys: 256 });
			let seen: string | number = -1;
			b.floor.offered = () => { seen = b.part.held!.take(77, miss => miss.id === 77)?.key ?? seen; };
			for (let id = first; id <= 77; id++) b.arrive(id, id);
			return seen;
		};
		expect(key(1)).toBe(key(77));
		expect(key(1)).not.toBe(-1);
	});

	it('stagedWrite keeps what fits its buffer and turns the newest away once it has waited at the door', () => {
		const b = bench('stagedWrite', { buffer: 3 });
		for (let i = 0; i < 4; i++) b.arrive(i + 1, i * 10);
		expect(b.counts).toEqual({ accepted: 3 });
		expect(b.held).toEqual([1, 2, 3, 4]);
		expect(b.part.level?.('pending')).toBe(4);
		b.run(1000);
		expect(b.failed).toEqual([[4, 30 + maxQueueWaitMs, true]]);
		expect(b.counts).toEqual({ accepted: 3, rejected: 1 });
		expect(b.part.status?.().queue).toEqual({ detail: '3 queued · 1 rejected', up: false });
		// Placement takes the oldest. An upload that then arrives finds room.
		const oldest = b.part.held!.take(1000)!;
		b.part.taken?.(oldest.id, 1000);
		b.part.held!.settle(oldest);
		b.part.done?.(oldest.id, 1100);
		expect(b.passed).toEqual([[1, 1100]]);
		b.arrive(5, 1200);
		expect(b.counts).toEqual({ accepted: 4, rejected: 1 });
	});

	it('stagedWrite without a buffer accepts an upload only when storage takes it while it waits at the door', () => {
		const b = bench('stagedWrite', { buffer: 0 });
		b.floor.offered = () => {
			const put = b.part.held!.take(0, item => item.id === 1);
			if (put) b.part.taken?.(put.id, 0);
		};
		b.arrive(1, 0);
		expect([b.counts, b.held]).toEqual([{ accepted: 1 }, []]);
		b.arrive(2, 10);
		expect(b.counts).toEqual({ accepted: 1 });
		// Storage frees up before the second upload's time is up.
		const put = b.part.held!.take(100)!;
		b.part.taken?.(put.id, 100);
		expect(b.counts).toEqual({ accepted: 2 });
		b.arrive(3, 200);
		b.run(1000);
		expect(b.failed).toEqual([[3, 200 + maxQueueWaitMs, true]]);
	});

	it('storageRegion looks up every waiting download at once and places one upload at a time, while each is up', () => {
		const gets = queue(work(1, 'get', 1, 0), work(2, 'get', 2, 0)), puts = queue(work(11, 'put', 11, 0), work(12, 'put', 12, 0));
		const b = bench('storageRegion', { age: -1, writeRate: 12 }, { gets, puts });
		b.part.open?.(0);
		// A lookup takes its few ms once it has crossed. Placing an upload takes a twelfth of a second, crossing included.
		expect(b.taken).toEqual([[1, 0, serveMs], [2, 0, serveMs], [11, 0, 1000 / 12 - hop]]);
		b.run(1000);
		expect(b.given).toEqual([[1, hop + serveMs], [2, hop + serveMs], [11, 1000 / 12], [12, 2000 / 12]]);
		// The second upload starts when the first is placed.
		expect(b.taken[3]).toEqual([12, 1000 / 12, 1000 / 12 - hop]);
		expect([gets.depth, puts.depth, gets.jobs.length, puts.jobs.length]).toEqual([0, 0, 0, 0]);
	});

	it('storageRegion restarts its index before its placement', () => {
		const gets = queue(work(1, 'get', 1, 0)), puts = queue(work(11, 'put', 11, 0));
		const b = bench('storageRegion', { age: 3, writeRate: 12 }, { gets, puts });
		b.part.open?.(0);
		expect(b.taken).toEqual([]);
		expect([b.part.level?.('index'), b.part.level?.('placement'), b.part.phase?.()]).toEqual([0, 0, 'Index restarting']);
		b.inputs.age = 11;
		b.at(1000);
		b.part.open?.(1);
		expect(ids(b.taken)).toEqual([1]);
		expect([b.part.level?.('index'), b.part.level?.('placement'), b.part.phase?.()]).toEqual([1, 0, 'Placement restarting']);
		b.inputs.age = 22;
		b.at(2000);
		b.part.open?.(2);
		expect(ids(b.taken)).toEqual([1, 11]);
		expect(b.part.phase?.()).toBe('Storage restored');
	});

	it('storageCell does one operation at a time and takes the kind it is told to prefer first', () => {
		const run = (preferredFirst: number) => {
			const gets = queue(work(1, 'get', 1, 0), work(2, 'get', 2, 0)), puts = queue(work(11, 'put', 11, 0));
			const b = bench('storageCell', { capacity: 8, preferredFirst, primaryReads: 0 }, { gets, puts });
			b.part.work?.(0);
			b.run(1000);
			return b.taken;
		};
		// Eight operations a second: each takes an eighth of a second from the moment the cell takes it.
		expect(run(0)).toEqual([[1, 0, 121], [2, 125, 121], [11, 250, 121]]);
		expect(run(1)).toEqual([[11, 0, 121], [1, 125, 121], [2, 250, 121]]);
		const none = bench('storageCell', { capacity: 0, preferredFirst: 0, primaryReads: 0 }, { gets: queue(work(1, 'get', 1, 0)), puts: queue() });
		none.part.work?.(0);
		expect(none.taken).toEqual([]);
		expect(none.part.status?.().cell).toEqual({ detail: 'No second cell installed', up: false });
	});
});

describe('parts of the click pipeline', () => {
	it('shardRouter routes nothing while a cell is over its thread limit, then rebuilds', () => {
		const b = bench('shardRouter', { age: -1, cells: 1, threads: 0 });
		b.part.open?.(0);
		expect(b.part.level?.('rate')).toBe(32);
		b.inputs.age = 0;
		b.part.open?.(1);
		expect([b.part.level?.('rate'), b.part.phase?.()]).toEqual([0, 'Peer thread limit exceeded']);
		b.inputs.age = 12;
		b.part.open?.(2);
		expect(b.part.phase?.()).toBe('Rebuilding shard maps');
		expect(b.part.level?.('rate')).toBeGreaterThan(0);
		expect(b.part.level?.('rate')).toBeLessThan(32);
	});

	it('producerLog holds events as staging holds uploads', () => {
		const b = bench('producerLog', { buffer: 2 });
		for (let i = 0; i < 3; i++) b.arrive(i + 1, i);
		b.run(1000);
		expect(b.counts).toEqual({ accepted: 2, rejected: 1 });
		expect(b.part.status?.().log.detail).toBe('2 waiting / 2');
	});

	it('consumers count one event each at a time, and take one only as fast as the fleet routes', () => {
		const events = queue(...[1, 2, 3, 4].map(id => work(id, 'event', id, 0)));
		const b = bench('consumers', { workers: 2, workerRate: 8, routeRate: 4 }, { work: events });
		b.part.open?.(0);
		// Two consumers are free, but the fleet routes one event every quarter second.
		expect(b.taken).toEqual([[1, 0, 121]]);
		b.run(1000);
		expect(b.taken.map(([id, at]) => [id, at])).toEqual([[1, 0], [2, 250], [3, 500], [4, 750]]);
		expect(b.given.map(([id, at]) => [id, at])).toEqual([[1, 125], [2, 375], [3, 625], [4, 875]]);
		expect(b.part.status?.().consumers.detail).toBe('4 counted this second');
	});

	it('consumers are held to their own pace when the fleet routes faster, and take nothing while it routes nothing', () => {
		const events = queue(...[1, 2, 3].map(id => work(id, 'event', id, 0)));
		const b = bench('consumers', { workers: 1, workerRate: 8, routeRate: 100 }, { work: events });
		b.part.open?.(0);
		b.run(1000);
		// Eight a second for one consumer: an event every eighth of a second.
		expect(b.taken.map(([id, at]) => [id, at])).toEqual([[1, 0], [2, 125], [3, 250]]);
		const stalled = bench('consumers', { workers: 2, workerRate: 8, routeRate: 0 }, { work: queue(work(1, 'event', 1, 0)) });
		stalled.part.open?.(0);
		stalled.run(1000);
		expect(stalled.taken).toEqual([]);
		// The fleet routes again from the next second.
		stalled.inputs.routeRate = 8;
		stalled.part.open?.(1);
		expect(ids(stalled.taken)).toEqual([1]);
	});
});

describe('the part library', () => {
	it('says for every part how requests and held work reach it', () => {
		const flows = Object.fromEntries(Object.entries(library).map(([kind, def]) =>
			[kind, [def.stream ? 'stream ' + def.stream.join('>') : def.tap ? 'tap ' + def.tap.join('>') : '', ...def.takes].filter(Boolean)]));
		expect(flows).toEqual({
			transit: [], shardRouter: [],
			resolver: ['stream requests>resolved'], service: ['stream requests>served'], servingSites: ['stream requests>served'],
			sampleEvery: ['tap requests>arrivals'], cachedRead: ['stream requests>served'],
			stagedWrite: ['stream arrivals>placed'], producerLog: ['stream arrivals>settled'],
			storageRegion: ['gets', 'puts'], storageCell: ['gets', 'puts'], consumers: ['work'],
		});
	});
});
