import { describe, expect, it } from 'vitest';
import { library } from '../components';
import type { Requests } from '../components/component';

/** Hands a part `count` requests numbered from `first`. Requests the part starts itself are numbered from 1000. */
function requests(first: number, count: number): Requests {
	let next = 1000 + first;
	return { ids: Array.from({ length: count }, (_, i) => first + i), spawn: () => next++ };
}

describe('incident parts name the requests they handle', () => {
	it('service passes the first to arrive, up to its capacity', () => {
		const step = library.service.create(1);
		const sample = step({ requests: 5, capacity: 3 }, 0, requests(1, 5));
		expect(sample.ports.served).toBe(3);
		expect(sample.handled).toEqual({ passed: [1, 2, 3], failed: [4, 5] });
	});

	it('sampleEvery starts one request of its own for every few that pass by', () => {
		const step = library.sampleEvery.create(1);
		const sample = step({ requests: 13, per: 6 }, 0, requests(1, 13));
		expect(sample.ports.arrivals).toBe(3);
		expect(sample.handled).toEqual({ entered: [1001, 1002, 1003], passed: [1001, 1002, 1003], failed: [] });
	});

	it('resolver fails the lookups no authority answers, and passes the ones a cached address still covers', () => {
		const step = library.resolver.create(1);
		const first = step({ requests: 24, authority: 1, ttl: 6 }, 0, requests(1, 24));
		expect(first.handled!.passed).toHaveLength(24);
		// The authority is gone. A cohort whose cached address has not expired still resolves; the others fail.
		const cached = step({ requests: 24, authority: 0, ttl: 6 }, 3, requests(101, 24));
		const { passed, failed } = cached.handled!;
		expect(passed.length).toBe(cached.ports.resolved);
		expect(passed.length).toBeGreaterThan(0);
		expect(failed.length).toBeGreaterThan(0);
		expect([...passed, ...failed].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => 101 + i));
		const expired = step({ requests: 24, authority: 0, ttl: 6 }, 30, requests(201, 24));
		expect(expired.ports.resolved).toBe(0);
		expect(expired.handled).toEqual({ passed: [], failed: Array.from({ length: 24 }, (_, i) => 201 + i) });
	});

	it('cachedRead passes a read the index or the fallback cell can serve and fails the rest by name', () => {
		const input = { offered: 8, requests: 6, primary: 0, fallback: 2, size: 0, hotShare: 0, hotKeys: 5, coldKeys: 256 };
		const sample = library.cachedRead.create(7)(input, 0, requests(1, 6));
		// No cache and no index: the fallback cell serves the first two reads to arrive.
		expect(sample.ports).toEqual({ served: 2, remaining: 0 });
		expect(sample.handled).toEqual({ passed: [1, 2], failed: [3, 4, 5, 6] });
		const healthy = library.cachedRead.create(7)({ ...input, primary: 1 }, 0, requests(1, 6));
		expect(healthy.handled).toEqual({ passed: [1, 2, 3, 4, 5, 6], failed: [] });
	});

	it('stagedWrite places the oldest upload first, keeps what fits its buffer and turns the newest away', () => {
		const step = library.stagedWrite.create(1);
		const blocked = { arrivals: 4, primaryRate: 0, reserved: 0, remaining: 0, buffer: 3 };
		const first = step(blocked, 0, requests(1, 4));
		expect(first.ports).toEqual({ placed: 0, pending: 3, rejected: 1 });
		expect(first.handled).toEqual({ passed: [], failed: [4] });
		// One place opens: the oldest staged upload takes it, and one of the two new ones fits the buffer.
		const second = step({ ...blocked, arrivals: 2, reserved: 1 }, 1, requests(11, 2));
		expect(second.ports).toEqual({ placed: 1, pending: 3, rejected: 1 });
		expect(second.handled).toEqual({ passed: [1], failed: [12] });
		const third = step({ ...blocked, arrivals: 0, primaryRate: 12 }, 2, requests(21, 0));
		expect(third.handled).toEqual({ passed: [2, 3, 11], failed: [] });
	});

	it('eventDelivery fails an event it refuses and passes one when it is counted, however much later', () => {
		const step = library.eventDelivery.create(1);
		const down = step({ arrivals: 5, routeRate: 0, workers: 1, buffer: 3 }, 0, requests(1, 5));
		expect(down.ports).toMatchObject({ accepted: 3, rejected: 2, settled: 0, pending: 3 });
		expect(down.handled).toEqual({ passed: [], failed: [4, 5] });
		// The route is back. The log is still full when the next event arrives; then the two oldest are counted.
		const up = step({ arrivals: 1, routeRate: 2, workers: 1, buffer: 3 }, 1, requests(11, 1));
		expect(up.ports).toMatchObject({ accepted: 0, rejected: 1, settled: 2, pending: 1 });
		expect(up.handled).toEqual({ passed: [1, 2], failed: [11] });
		const rest = step({ arrivals: 1, routeRate: 8, workers: 1, buffer: 3 }, 2, requests(21, 1));
		expect(rest.handled).toEqual({ passed: [3, 21], failed: [] });
	});

	it('servingSites passes a page when its reply lands, which for a late request is the next second', () => {
		const step = library.servingSites.create(1);
		const input = { requests: 6, sites: 1, mainRate: 48, siteRate: 12, mainOnline: 1, arrivalWindowMs: 1198 };
		const first = step(input, 0, requests(1, 6));
		const handled = first.handled!;
		expect(first.ports.served).toBe(handled.passed.length);
		expect(handled.failed).toEqual([]);
		// The last request left with too little of the second to be answered in it.
		expect(handled.passed).toEqual([1, 2, 3, 4, 5]);
		expect(handled.leftAt).toHaveLength(5);
		for (const at of handled.leftAt!) expect(at).toBeGreaterThan(0);
		const second = step({ ...input, requests: 0 }, 1, requests(11, 0));
		expect(second.handled!.passed).toEqual([6]);
		expect(second.handled!.leftAt![0]).toBeLessThan(200);
	});

	it('servingSites fails the requests no transit path carries', () => {
		const step = library.servingSites.create(1);
		const cut = step({ requests: 4, sites: 0, mainRate: 48, siteRate: 12, mainOnline: 0, arrivalWindowMs: 800 }, 0, requests(1, 4));
		expect(cut.ports.served).toBe(0);
		expect([...cut.handled!.failed].sort()).toEqual([1, 2, 3, 4]);
	});

	it('every part that requests pass through says which input counts them and which output passes them on', () => {
		const streams = Object.fromEntries(Object.entries(library).flatMap(([kind, def]) => def.stream ? [[kind, def.stream]] : []));
		expect(streams).toEqual({
			resolver: ['requests', 'resolved'], service: ['requests', 'served'], servingSites: ['requests', 'served'],
			sampleEvery: ['requests', 'arrivals'], cachedRead: ['requests', 'served'], stagedWrite: ['arrivals', 'placed'],
			eventDelivery: ['arrivals', 'settled'],
		});
	});
});
