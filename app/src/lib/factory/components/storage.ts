import { component, status } from './component';
import { storageRecovery } from './storage-recovery';
export const storageRegion = component(
	['age', 'writeRate'],
	['index', 'placementRate'],
	{
		index: { name: 'Regional index', art: 'primary', idle: 'Locates existing objects.' },
		placement: {
			name: 'Regional placement',
			art: 'primary',
			idle: 'Allocates storage for new uploads.',
		},
	},
	() => (p) => {
		const { index, placement } = storageRecovery(p.age);
		return {
			ports: { index: Number(index), placementRate: placement ? p.writeRate : 0 },
			phase:
				p.age < 0
					? undefined
					: !index
						? 'Index restarting'
						: !placement
							? 'Placement restarting'
							: 'Storage restored',
			status: {
				index: status(index ? 'GET available' : 'GET unavailable', index),
				placement: status(placement ? 'PUT available' : 'PUT unavailable', placement),
			},
		};
	},
);
export const reservation = component(
	['capacity', 'preferredFirst', 'primaryRate', 'primaryReads', 'arrivals', 'pending'],
	['reserved', 'available'],
	{
		cell: {
			name: 'Independent cell',
			art: 'replica',
			idle: 'Shares fallback capacity between reads and writes.',
		},
	},
	() => (p) => {
		const reserved =
			!p.primaryRate && p.preferredFirst ? Math.min(p.capacity, p.arrivals + p.pending) : 0;
		return {
			ports: { reserved, available: p.capacity - reserved },
			status: {
				cell: status(
					p.capacity
						? p.capacity + ' ops/s · ' + (p.preferredFirst ? 'uploads first' : 'downloads first')
						: 'No second cell installed',
					p.capacity > 0 || p.primaryReads > 0,
				),
			},
		};
	},
);
export const cachedRead = component(
	['offered', 'requests', 'primary', 'fallback', 'size', 'hotShare', 'hotKeys', 'coldKeys'],
	['served', 'remaining'],
	{
		cache: {
			name: 'Edge cache',
			art: 'cache',
			idle: 'Serves cached downloads without the regional index.',
		},
	},
	(seed) => {
		const cache = new Map<number, true>();
		let rng = seed >>> 0;
		function draw() {
			rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
			return rng / 4294967296;
		}
		return (p, _second, { ids }) => {
			let served = 0,
				hits = 0,
				remaining = p.fallback;
			const passed: number[] = [], failed: number[] = [];
			for (let i = 0; i < p.offered; i++) {
				const key =
					draw() < p.hotShare
						? Math.floor(draw() * p.hotKeys)
						: p.hotKeys + Math.floor(draw() * p.coldKeys);
				// Advance the original workload even for arrivals lost on an upstream route.
				if (i >= p.requests) continue;
				if (cache.delete(key)) hits++;
				else if (!p.primary) {
					if (!remaining) {
						failed.push(ids[i]);
						continue;
					}
					remaining--;
				}
				served++;
				passed.push(ids[i]);
				if (p.size) {
					cache.set(key, true);
					if (cache.size > p.size) cache.delete(cache.keys().next().value!);
				}
			}
			return {
				handled: { passed, failed },
				ports: { served, remaining },
				status: { cache: status(hits + ' hits / ' + p.requests + ' reads') },
			};
		};
	},
	['requests', 'served'],
);
export const stagedWrite = component(
	['arrivals', 'primaryRate', 'reserved', 'remaining', 'buffer'],
	['placed', 'pending', 'rejected'],
	{
		queue: {
			name: 'Upload staging',
			art: 'app',
			idle: 'Holds accepted writes until placement is available.',
		},
	},
	() => {
		let pending = 0;
		// The staged uploads, oldest first: placement takes from the front and a full buffer turns the newest away.
		let staged: number[] = [];
		return (p, _second, { ids }) => {
			const due = pending + p.arrivals,
				placed = Math.min(due, p.primaryRate + p.reserved + p.remaining);
			pending = Math.min(p.buffer, due - placed);
			const rejected = due - placed - pending;
			const waiting = staged.concat(ids.slice(0, p.arrivals));
			staged = waiting.slice(placed, placed + pending);
			return {
				handled: { passed: waiting.slice(0, placed), failed: waiting.slice(placed + pending) },
				ports: { placed, pending, rejected },
				status: { queue: status(pending + ' queued · ' + rejected + ' rejected', rejected === 0) },
			};
		};
	},
	['arrivals', 'placed'],
);
