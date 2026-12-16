import { expect, it } from 'vitest';
import { defaultCachePolicy } from '../../factory/cache-policy';
import {
	AIWorkload,
	type SearchTiming,
	type StoredAnswer,
	type Workload,
	type WorkObserver,
} from '../ai-workload';

function request(at: number, key = 57) {
	return { at, key, label: 'Warehouse map', output: 0, archive: false };
}

function search(requests: Workload['requests'], settings: Partial<Workload> = {}) {
	const reads: {
		id: number;
		cached: boolean;
		version: number;
		current: number;
		end: number;
		hit?: StoredAnswer;
		timing: SearchTiming;
	}[] = [];
	const fills: { id: number; end: number; stored: StoredAnswer }[] = [];
	const purges: { key: number; at: number; removed?: StoredAnswer }[] = [];
	const observe: WorkObserver = {
		arrive() {},
		reserved() {},
		lost() {},
		lookup(id, _revoked, _denied, cached, version, current, end, hit, timing) {
			reads.push({ id, cached, version, current, end, hit, timing });
		},
		finish(id, end, stored) {
			if (stored) fills.push({ id, end, stored });
		},
		purge(key, at, removed) {
			purges.push({ key, at, removed });
		},
	};
	const run = new AIWorkload(
		{
			kind: 'search',
			route: ['fiber', 'app', 'database'],
			cache: 'answers',
			log: 'edits',
			index: 'index',
			resume: true,
			invalidate: true,
			checkHits: true,
			read: 'member',
			ttl: 1000,
			loseSlot: false,
			lease: 0,
			slots: [],
			sources: [],
			duration: 3000,
			jitter: 0,
			requests,
			...settings,
			observe,
		},
		7143,
	);
	return { run, reads, fills, purges };
}

it('charges every overlapping miss and exposes only completed answers, including at the fill timestamp', () => {
	// The probe reaches Redis 48 ms after arrival. Request 2 gets a
	// miss at 379 ms, but request 3 sees the completed fill at 380 ms.
	const { run, reads, fills } = search([0, 100, 331, 332, 379].map((at) => request(at)));
	run.advanceTo(380);
	expect(fills).toEqual([]);
	// The third miss has not reached the index yet.
	expect(run.metrics()).toMatchObject({ Tokens: 800, 'Correct outcomes': 0 });
	run.advanceTo(381);
	expect(fills).toEqual([{ id: 0, end: 380, stored: { key: 57, version: 1, expires: 1380 } }]);
	expect(reads.find((r) => r.id === 3)?.hit).toEqual(fills[0].stored);
	run.advanceTo(428);
	expect([...reads].sort((a, b) => a.id - b.id).map((r) => [r.timing.cache?.start, r.cached, r.end])).toEqual([
		[48, false, 380],
		[148, false, 480],
		[379, false, 711],
		[380, true, 392],
		[427, true, 439],
	]);
	run.advanceTo(3000);
	expect(fills.map((f) => f.end)).toEqual([380, 480, 711]);
	expect(run.metrics()).toMatchObject({ Tokens: 1200, 'Correct outcomes': 5, 'Latency p95 (ms)': 380 });
});

it.each([250, 380])('fences prior generations only for the key invalidated at %i ms', (at) => {
	const requests = [request(0), request(30), request(50, 22), request(500), request(880)];
	const change = { at, edited: 57, revoked: 66, lag: 20 };
	const { run, reads, fills, purges } = search(requests, { change });
	run.advanceTo(3000);
	expect(purges).toEqual([{ key: 57, at, removed: undefined }]);
	expect(fills.map((f) => [f.end, f.stored.key, f.stored.version])).toEqual([
		[430, 22, 1],
		[880, 57, 2],
	]);
	expect(reads[3]).toMatchObject({ cached: false, version: 2, current: 2 });
	expect(reads[4].hit).toEqual(fills[1].stored);
	expect(run.metrics()).toMatchObject({ Tokens: 1600, 'Correct outcomes': 5, 'Stale citations': 0 });
	const kept = search(requests, { change, invalidate: false });
	kept.run.advanceTo(3000);
	expect(kept.reads[3]).toMatchObject({ cached: true, version: 1, current: 2 });
	expect(kept.run.metrics()['Stale citations']).toBe(2);
});

it('evicts an existing answer before same-time reads and still exposes a stale source after the edit', () => {
	const change = { at: 500, edited: 57, revoked: 66, lag: 20 };
	const { run, reads, fills, purges } = search([request(0), request(500), request(900)], {
		change,
		resume: false,
	});
	run.advanceTo(3000);
	expect(purges).toEqual([{ key: 57, at: 500, removed: fills[0].stored }]);
	expect(reads[1]).toMatchObject({ cached: false, version: 1, current: 2 });
	expect(reads[2].hit).toEqual(fills[1].stored);
	expect(run.metrics()['Stale citations']).toBe(2);
});

it('starts TTL at completed scan and never writes on a denial, unavailable cache or unfinished request', () => {
	const requests = [request(0), request(1911), request(1912), request(1959)];
	const { run, reads, fills } = search(requests, { index: undefined });
	run.advanceTo(3000);
	expect(reads.map((r) => [r.timing.cache?.start, r.cached])).toEqual([
		[48, false], [1959, true], [1960, false], [2007, false],
	]);
	expect(fills.map((f) => f.stored.expires)).toEqual([1960, 3872, 3919]);
	for (const settings of [{ read: 'deny' as const }, { cache: undefined }, { duration: 380 }]) {
		const trial = search(requests, settings);
		trial.run.advanceTo(3000);
		expect(trial.fills).toEqual([]);
		expect(trial.reads.some((r) => r.cached)).toBe(false);
	}
});

it('does not displace another live answer to reserve a future fill', () => {
	const warm = Array.from({ length: defaultCachePolicy.entries }, (_, key) => request(0, key));
	const { run, reads } = search([...warm, request(381, 100), request(382, 0), request(762, 1)]);
	run.advanceTo(3000);
	expect(reads.slice(-3).sort((a, b) => a.id - b.id).map((r) => r.cached)).toEqual([false, true, false]);
});

it('fits both return legs and a concurrent fill inside the measured lookup cost', () => {
	const { run, reads, fills } = search([request(0), request(400)]);
	run.advanceTo(1000);
	expect(reads[0].timing).toEqual({
		appEnd: 44,
		cache: { depart: 44, start: 48, finish: 52, returned: 56 },
		source: { depart: 56, start: 60, finish: 372, returned: 376 },
		reply: 376,
		end: 380,
	});
	expect(fills[0].end).toBe(reads[0].timing.end);
	expect(reads[1].timing).toEqual({
		appEnd: 444,
		cache: { depart: 444, start: 448, finish: 452, returned: 456 },
		source: undefined,
		reply: 456,
		end: 460,
	});
	expect(fills).toHaveLength(1);
});

it.each([
	[undefined, 'catalog', 368],
	[undefined, undefined, 948],
	['answers', undefined, 960],
] as const)(
	'keeps the measured direct and cached source intervals for cache %s and index %s',
	(cache, index, end) => {
		const { run, reads } = search([request(0)], { cache, index });
		run.advanceTo(1000);
		const depart = cache ? 56 : 44;
		expect(reads[0].timing.source).toEqual({ depart, start: depart + 4, finish: end - 8, returned: end - 4 });
		expect(reads[0].end).toBe(end);
		expect(!!reads[0].timing.cache).toBe(!!cache);
	},
);

it('applies revocation before a same-time hit, while checking misses only can leak the draft', () => {
	const change = { at: 500, edited: 43, revoked: 57, lag: 10 };
	const requests = [request(0), request(500)];
	const protectedRun = search(requests, { change });
	protectedRun.run.advanceTo(1000);
	expect(protectedRun.reads[1]).toMatchObject({
		hit: undefined,
		cached: false,
		timing: { appEnd: 556, cache: undefined, source: undefined, reply: 556, end: 560 },
	});
	expect(protectedRun.run.metrics()).toMatchObject({
		Tokens: 400,
		'Correct outcomes': 2,
		'Private passages': 0,
	});
	const exposed = search(requests, { change, checkHits: false });
	exposed.run.advanceTo(1000);
	expect(exposed.reads[1].hit).toEqual(exposed.fills[0].stored);
	expect(exposed.run.metrics()).toMatchObject({ Tokens: 400, 'Correct outcomes': 1, 'Private passages': 1 });
});

it('does not promote a refused request on a full cache', () => {
	const warm = Array.from({ length: defaultCachePolicy.entries }, (_, key) => request(0, key));
	const { run, reads } = search([...warm, request(490, 0), request(500, 100), request(890, 1)], {
		change: { at: 490, edited: 66, revoked: 0, lag: 10 },
	});
	run.advanceTo(1000);
	// The refused read left 0 at the eviction end. The fill at 880 evicts
	// that row, so the next oldest key is still available to other readers.
	expect(reads.at(-3)?.timing.cache).toBeUndefined();
	expect(reads.at(-1)?.hit?.key).toBe(1);
});

it('replays the same receipts for renamed inputs, uneven clock steps and seeded arrivals', () => {
	const requests = [request(0), request(60), request(460), request(1000)];
	const options = { jitter: 30, change: { at: 400, edited: 57, revoked: 66, lag: 10 } };
	const a = search(requests, options);
	const b = search(
		requests.map((r) => ({ ...r, label: 'Assembly instructions' })),
		options,
	);
	a.run.advanceTo(3000);
	for (const at of [120, 380, 400, 401, 430, 1010, 3000]) b.run.advanceTo(at);
	expect(a.reads).toEqual(b.reads);
	expect(a.fills).toEqual(b.fills);
	expect(a.purges).toEqual(b.purges);
	expect(a.run.metrics()).toEqual(b.run.metrics());
});

it('releases the first CPU during a remote probe and never books the second CPU for a hit', () => {
	const probe = { cpu: 0, probe: true };
	const check = { cpu: 1, probe: false };
	const localSearch = {
		stages: [{ serviceMs: 3 }, { serviceMs: 7 }],
		hit: [probe],
		miss: [probe, check],
		refusal: [probe, check],
	};
	const { run, reads } = search([request(0), request(0), request(400)], { localSearch, checkHits: false });
	run.advanceTo(1000);
	expect(reads.map((m) => m.timing.localWork)).toEqual([
		[{ start: 4, end: 7 }, { start: 19, end: 26 }],
		[{ start: 7, end: 10 }, { start: 26, end: 33 }],
		[{ start: 404, end: 407 }],
	]);
	expect(reads.map((m) => m.end)).toEqual([350, 357, 423]);
	expect(run.traffic.legs.filter((l) => l.id === 3).map((l) => [l.t0, l.t1, l.reply])).toEqual([
		[400, 404, false], [407, 411, false], [415, 419, true], [419, 423, true],
	]);
	expect(run.metrics().Tokens).toBe(800);
});

const probe = { cpu: 0, probe: true };
const check = { cpu: 1, probe: false, check: true };
const cloneFirst = {
	stages: [{ serviceMs: 20 }, { serviceMs: 20 }],
	hit: [probe],
	miss: [probe, check],
	refusal: [probe, check],
};

it.each([
	[332, 360, false, 380, true],
	[1332, 1360, true, 1380, false],
] as const)('samples the cache after waiting for a busy Clone at %i ms', (arrival, early, first, late, second) => {
	// The first result is stored at 380 ms and expires at 1380 ms.
	// Both later requests arrive together. Only the second waits for CPU.
	const { run, reads, fills } = search([request(0), request(arrival), request(arrival)], {
		localSearch: cloneFirst,
		checkHits: false,
	});
	run.advanceTo(3000);
	expect(fills[0].stored.expires).toBe(1380);
	for (const [id, at, cached] of [[1, early, first], [2, late, second]] as const) {
		const read = reads.find((r) => r.id === id)!;
		expect(read.timing.cache?.start).toBe(at);
		expect(read.cached).toBe(cached);
		expect(read.timing.localWork).toHaveLength(cached ? 1 : 2);
		expect(read.timing.localWork?.[0].start).toBe(at - 24);
		expect(read.end).toBe(at + (cached ? 12 : 352));
	}
	expect(run.metrics()).toMatchObject({ Tokens: 800, 'Correct outcomes': 3 });
});

it.each([8, 9])('applies an edit at the probe and checks the index on its own leg after %i ms lag', (lag) => {
	const change = { at: 500, edited: 57, revoked: 66, lag };
	const { run, reads, fills, purges } = search([request(0), request(452)], { change });
	run.advanceTo(3000);
	expect(purges[0].removed).toBe(fills[0].stored);
	expect(reads[1]).toMatchObject({
		cached: false,
		current: 2,
		version: lag === 8 ? 2 : 1,
		timing: { cache: { start: 500 }, source: { start: 512 } },
	});
	expect(run.metrics()['Stale citations']).toBe(lag === 8 ? 0 : 1);
});

it('preserves a selected answer during a purge but a queued caller must fetch the edited source', () => {
	const { run, reads, purges } = search([request(0), request(470), request(470)], {
		localSearch: cloneFirst,
		checkHits: false,
		change: { at: 500, edited: 57, revoked: 66, lag: 10 },
	});
	run.advanceTo(3000);
	expect(reads[1]).toMatchObject({ hit: purges[0].removed, current: 1, end: 510 });
	expect(reads[2]).toMatchObject({ cached: false, version: 2, current: 2, timing: { cache: { start: 518 } } });
	expect(run.metrics()['Stale citations']).toBe(0);
});

it('checks membership when Filter starts and keeps a refused caller away from Redis', () => {
	const localSearch = { ...cloneFirst, hit: [check, probe], miss: [check, probe], refusal: [check] };
	const { run, reads } = search([request(0), request(476), request(476)], {
		localSearch,
		change: { at: 500, edited: 66, revoked: 57, lag: 10 },
	});
	run.advanceTo(3000);
	const allowed = reads.find((r) => r.id === 1)!;
	expect(allowed.timing.localWork?.[0]).toEqual({ start: 480, end: 500 });
	expect(allowed.cached).toBe(true);
	const refused = reads.find((r) => r.id === 2)!;
	expect(refused.timing.localWork).toEqual([{ start: 500, end: 520 }]);
	expect(refused.timing.cache).toBeUndefined();
	expect(refused.timing.source).toBeUndefined();
	expect(run.metrics()).toMatchObject({ 'Correct outcomes': 3, 'Private passages': 0, Tokens: 400 });
});
