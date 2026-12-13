import { BrokerQueue } from '../../game/resources/broker';
import { component, serveMs, status, work, type Work } from './component';
import { Crew, buffer, holding } from './held-work';
import { maxQueueWaitMs } from '../sandbox-network';
import { storageRecovery } from './storage-recovery';

/**
 * A draw in [0, 1) that belongs to request `id` alone: a download asks for the same object whatever the design
 * does with the requests around it.
 */
function drawFor(seed: number, id: number, n: number) {
	let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(id * 2 + n + 1, 0xc2b2ae35);
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Regional storage. Its index answers every lookup that waits while it is up, and its placement allocates one
 * upload at a time. Both stop while the region restarts, and the index comes back first.
 */
export const storageRegion = component(
	['age', 'writeRate', 'gets', 'puts'],
	['index', 'placement'],
	{
		index: { name: 'Regional index', art: 'primary', idle: 'Locates existing objects.' },
		placement: {
			name: 'Regional placement',
			art: 'primary',
			idle: 'Allocates storage for new uploads.',
		},
	},
	(_seed, host) => {
		let age = -1, state = storageRecovery(-1);
		let placing: Crew | undefined;
		const lookups = new Map<number, Work>();
		const run = (at: number) => {
			if (state.index) {
				const gets = host.source('gets');
				for (let get = gets.take(at); get; get = gets.take(at)) {
					lookups.set(get.id, get);
					host.wake(host.take(gets, get, at, serveMs), get.id);
				}
			}
			placing ??= new Crew(host, [host.source('puts')], 1,
				{ cycleMs: () => 1000 / host.read('writeRate'), ready: () => state.placement });
			placing.run(at);
		};
		return {
			open() {
				age = host.read('age');
				state = storageRecovery(age);
				run(host.now);
			},
			work: run,
			wake(at, token) {
				const get = lookups.get(token);
				if (get) {
					lookups.delete(token);
					host.give(host.source('gets'), get, at);
				}
				run(at);
			},
			level: port => Number(port === 'index' ? state.index : state.placement),
			phase: () => age < 0
				? undefined
				: !state.index
					? 'Index restarting'
					: !state.placement
						? 'Placement restarting'
						: 'Storage restored',
			status: () => ({
				index: status(state.index ? 'GET available' : 'GET unavailable', state.index),
				placement: status(state.placement ? 'PUT available' : 'PUT unavailable', state.placement),
			}),
		};
	},
	{ takes: ['gets', 'puts'] },
);
/**
 * A storage cell with an index and placement of its own. It does one operation at a time, `capacity` a second,
 * and takes a waiting upload or a waiting download first as it is told.
 */
export const storageCell = component(
	['capacity', 'preferredFirst', 'primaryReads', 'gets', 'puts'],
	[],
	{
		cell: {
			name: 'Independent cell',
			art: 'replica',
			idle: 'Shares fallback capacity between reads and writes.',
		},
	},
	(_seed, host) => {
		let crew: Crew | undefined;
		const run = (at: number) => {
			if (!host.read('capacity')) return;
			const gets = host.source('gets'), puts = host.source('puts');
			crew ??= new Crew(host, host.read('preferredFirst') ? [puts, gets] : [gets, puts], 1,
				{ cycleMs: () => 1000 / host.read('capacity') });
			crew.run(at);
		};
		return {
			work: run,
			wake: run,
			status: () => {
				const capacity = host.read('capacity');
				return {
					cell: status(
						capacity
							? capacity + ' ops/s · ' + (host.read('preferredFirst') ? 'uploads first' : 'downloads first')
							: 'No second cell installed',
						capacity > 0 || host.read('primaryReads') > 0,
					),
				};
			},
		};
	},
	{ takes: ['gets', 'puts'] },
);
/**
 * The edge cache. A download it holds is answered at the edge. One it misses waits for storage to look the
 * object up, and fails when no storage takes it in time.
 */
export const cachedRead = component(
	['requests', 'size', 'hotShare', 'hotKeys', 'coldKeys'],
	['served'],
	{
		cache: {
			name: 'Edge cache',
			art: 'cache',
			idle: 'Serves cached downloads without the regional index.',
		},
	},
	(seed, host) => {
		// Least recently used first.
		const cache = new Map<number, true>();
		const held = new BrokerQueue<Work>(holding);
		const misses = new Map<number, Work>();
		let reads = 0, hits = 0;
		const keep = (key: number) => {
			const size = host.read('size');
			if (!size) return;
			cache.set(key, true);
			if (cache.size > size) cache.delete(cache.keys().next().value!);
		};
		return {
			held,
			arrive(id, at) {
				reads++;
				const hot = host.read('hotKeys');
				const key = drawFor(seed, id, 0) < host.read('hotShare')
					? Math.floor(drawFor(seed, id, 1) * hot)
					: hot + Math.floor(drawFor(seed, id, 1) * host.read('coldKeys'));
				if (cache.delete(key)) {
					hits++;
					keep(key);
					return host.pass(id, at + serveMs);
				}
				const miss = work(id, 'get', key, at);
				misses.set(id, miss);
				held.admit(miss);
				host.offer();
				if (miss.state !== 'waiting') return;
				host.hold(id);
				host.wake(at + maxQueueWaitMs, id);
			},
			wake(at, token) {
				const miss = misses.get(token);
				if (miss?.state !== 'waiting') return;
				misses.delete(token);
				held.drop(miss);
				host.fail(token, at);
			},
			done(id, at) {
				const miss = misses.get(id);
				misses.delete(id);
				if (typeof miss?.key === 'number') keep(miss.key);
				host.pass(id, at);
			},
			status: () => ({ cache: status(hits + ' hits / ' + reads + ' reads') }),
			close() { reads = hits = 0; },
		};
	},
	{ stream: ['requests', 'served'] },
);
/** Staging for uploads: each waits here until storage has placed it. Without staging, an upload waits only as long as a request may. */
export const stagedWrite = component(
	['arrivals', 'buffer'],
	['placed', 'accepted', 'pending', 'rejected'],
	{
		queue: {
			name: 'Upload staging',
			art: 'app',
			idle: 'Holds accepted writes until placement is available.',
		},
	},
	(_seed, host) => {
		const staged = buffer(host, 'put', maxQueueWaitMs);
		return {
			held: staged.held,
			arrive: staged.arrive,
			taken: staged.taken,
			wake: staged.wake,
			done: staged.done,
			level: port => port === 'pending' ? staged.held.depth : undefined,
			status: () => ({ queue: status(staged.held.depth + ' queued · ' + staged.rejected + ' rejected', staged.rejected === 0) }),
			close: staged.close,
		};
	},
	{ stream: ['arrivals', 'placed'] },
);
