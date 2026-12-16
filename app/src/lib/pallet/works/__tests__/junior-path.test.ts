import { expect, it } from 'vitest';
import { juniorPath } from '../junior-path';
import { juniorIndex } from '../junior-index';
import { passes } from '../playback';
import { pathWins } from './junior-path-fixture';
const path = (key: string) => juniorPath.cards.find((c) => c.id + '/' + c.goal === key)!;
const run = (key: string, pins: number[]) => juniorPath.run(path(key), pins, 7143);

for (const card of juniorPath.cards) {
	const key = card.id + '/' + card.goal;
	it(key + ' runs the same operations with renamed labels and arbitrary targets', () => {
		const win = pathWins[key];
		const result = juniorPath.run(card, win, 7143);
		const copy = structuredClone(card);
		copy.id = 'another';
		copy.title = copy.brief = copy.lesson = 'another';
		for (const p of copy.pads) p.name = 'other';
		for (const s of copy.sockets) {
			s.title = 'other';
			s.options = s.options.map(() => '-');
		}
		expect(juniorPath.run(copy, win, 7143)).toEqual(result);
		expect(juniorPath.run({ ...copy, check: [] }, win, 7143).marks).toEqual(result.marks);
	});
}

it('reports a missing database link on a fitted Clone and lets local storage run without it', () => {
	const card = path('on-call/1');
	const disconnected = { ...card.fixed, db: false };
	const play = (embedded: boolean) =>
		juniorPath.run({ ...card, fixed: { ...disconnected, embedded } }, pathWins['on-call/1'], 7143);
	const remote = play(false);
	const failures = remote.marks.filter((m) => m.op === 'drop');
	expect(failures).toHaveLength(card.load.requests.length);
	expect(failures.every((m) => m.pad === 1 && m.text === 'No database connection.')).toBe(true);
	expect(remote.marks.some((m) => m.pad === 2)).toBe(false);
	expect(play(true).marks.some((m) => m.op === 'drop')).toBe(false);
});

it('locates the same late clone at the queue that actually held its request', () => {
	for (const [key, pad, place, at] of [
		['on-call/1', 1, 'App', 58],
		['on-call/2', 2, 'Disk', 69],
	] as const) {
		const card = path(key);
		const r = juniorPath.run(card, card.start, 7143);
		const late = r.marks.find((m) => m.slip?.late)!;
		expect(late).toMatchObject({ key: 3, at: 143, request: { at: 54 }, slip: { complete: true, lateByMs: 7 } });
		expect(r.marks.find((m) => m.key === late.key && m.op === 'wait')).toMatchObject({ pad, at, until: at + 36 });
		expect(late.diagnosis).toEqual({ pad, summary: 'Kit 4 · ' + place + ' wait 36 ms · 7 ms late' });
		expect(r.checks[0].value).toBe(3);
		const clear = juniorPath.run(card, pathWins[key], 7143);
		expect(clear.checks[0].value).toBe(10);
		expect(clear.marks.some((m) => m.diagnosis)).toBe(false);
		// Service alone now exceeds the deadline, even with an empty queue.
		const slow = juniorPath.run({ ...card, limit: 50 }, card.start, 7143);
		expect(slow.marks.filter((m) => m.slip?.late)).toHaveLength(10);
		expect(slow.marks.some((m) => m.diagnosis)).toBe(false);
	}
});

it('keeps a pool wait at the app and includes the same pallet’s earlier CPU wait', () => {
	const base = path('on-call/2');
	const card = { ...base, fixed: { ...base.fixed, pool: 1 } };
	const pooled = juniorPath.run(card, card.start, 7143);
	expect(pooled.marks.find((m) => m.slip?.late)?.diagnosis).toEqual({
		pad: 1, summary: 'Kit 4 · Pool wait 36 ms · 7 ms late',
	});
	const requests = card.load.requests.slice(0, 3).map((d) => ({ ...d, at: 0 }));
	const mixed = juniorPath.run({ ...card, load: { ...card.load, requests } }, [0, 0], 7143);
	expect(mixed.marks.filter((m) => m.slip?.late).map((m) => m.diagnosis)).toEqual([
		{ pad: 1, summary: 'Kit 2 · Pool wait 23 ms + App 7 ms · 1 ms late' },
		{ pad: 1, summary: 'Kit 3 · Pool wait 46 ms + App 14 ms · 31 ms late' },
	]);
});

it('leaves tied queues and waits that only cover the miss together unattributed', () => {
	const card = path('on-call/2');
	const requests = card.load.requests.slice(0, 2).map((d) => ({ ...d, at: 0 }));
	const late = (diskMs: number, limit: number) => {
		const load = { ...card.load, requests, diskMs };
		const r = juniorPath.run({ ...card, load, limit }, [0, 0], 7143);
		return r.marks.find((m) => m.slip?.late)!;
	};
	// Both queues hold the second pallet 7 ms. Either exceeds the 2 ms miss.
	const tied = late(14, 49);
	expect(tied.slip?.lateByMs).toBe(2);
	expect(tied.diagnosis).toBeUndefined();
	const partial = late(30, 57);
	expect(partial.slip?.lateByMs).toBe(26);
	expect(partial.diagnosis).toBeUndefined();
	expect(late(30, 82).diagnosis).toEqual({ pad: 2, summary: 'Kit 2 · Disk wait 23 ms + App 7 ms · 1 ms late' });
});

it('follows the measured bottleneck when scaling launch workers and disk lanes separately', () => {
	const card = path('app-outages/2');
	const starter = juniorPath.run(card, card.start, 7143);
	expect(starter.checks[0].value).toBe(2);
	const miss = starter.marks[starter.checks[0].focus!];
	expect(miss).toMatchObject({
		key: 2, at: 142, request: { at: 20 },
		diagnosis: { pad: 3, summary: 'Kit 3 · App wait 40 ms + Disk 4 ms · 22 ms late' },
	});
	expect(starter.marks.filter((m) => m.op === 'wait' && m.key === miss.key && m.at < miss.at)).toMatchObject([
		{ pad: 3, at: 24, until: 64, text: 'Pallet 3 · Wait 40 ms for an app slot.' },
		{ pad: 2, at: 98, until: 102 },
	]);
	const firstMiss = (pins: number[]) => run('app-outages/2', pins).marks.find((m) => m.slip?.late)?.diagnosis;
	expect(firstMiss([1, 1, 0, 1])).toEqual({ pad: 3, summary: 'Kit 3 · App wait 40 ms · 18 ms late' });
	expect(firstMiss([2, 2, 2, 0])).toEqual({ pad: 2, summary: 'Kit 3 · Disk wait 44 ms · 22 ms late' });
	const clear = run('app-outages/2', [2, 2, 2, 2]);
	expect(clear.checks[0].value).toBe(12);
	expect(clear.marks.some((m) => m.diagnosis)).toBe(false);
});

it('traces an early receipt to the writer and an overlapping lease to the promotion', () => {
	const local = run('breaking-news/1', [0, 0, 0, 0]);
	expect(local.marks[local.checks[0].focus!]).toMatchObject({
		at: 53,
		diagnosis: { pad: 2, summary: 'Receipt 53 ms · replica 132 ms' },
	});
	const both = run('breaking-news/1', [1, 0, 0, 0]);
	expect(both.marks.filter((m) => m.pad === 0 && m.slip).map((m) => m.at)).toEqual([144, 209]);
	expect(both.checks.every(passes)).toBe(true);
	const early = run('breaking-news/3', [1, 1, 0, 1]);
	expect(early.marks[early.checks[3].focus!]).toMatchObject({
		at: 265,
		diagnosis: { pad: 3, summary: 'Promoted at 265 ms · old lease still active' },
	});
});

it('judges both the contents and the reply deadline before crediting replication', () => {
	for (const key of ['breaking-news/1', 'breaking-news/2']) {
		const original = path(key);
		const card = structuredClone(original);
		card.load.requests[0].parcel!.load = 0;
		const r = juniorPath.run(card, pathWins[key], 7143);
		expect(r.checks[0].value).toBe(1);
		expect(r.marks.find((m) => m.slip)?.slip?.complete).toBe(false);
		expect(juniorPath.run({ ...original, limit: 10 }, pathWins[key], 7143).checks[0].value).toBe(0);
	}
	const refused = run('breaking-news/2', [1, 1, 0, 0]).marks.find((m) => m.stage === 'Refused')!;
	expect(refused.order?.actual).toEqual([]);
	expect(refused.request?.order.actual.length).toBeGreaterThan(0);
});

it('can spread workers across three platforms or fit larger platforms and still overload storage', () => {
	const compare = (p: number[]) => run('app-outages/2', p).checks.map((c) => c.value);
	expect(compare([3, 3, 0, 0])).toEqual([2, 19]);
	expect(compare([3, 3, 0, 2])).toEqual([12, 28]);
	expect(compare([2, 2, 2, 2])).toEqual([12, 24]);
	const r = run('app-outages/2', [3, 1, 3, 2]);
	const point = r.marks[r.checks[0].focus!];
	expect(point.slip?.late).toBe(true);
	expect(point.at - point.request!.at).toBeGreaterThan(100);
});

it('separates overflow before the fiber from rack drops and prices two alternate solutions', () => {
	const measure = (pins: number[]) => run('request-path/3', pins).checks.map((c) => c.value);
	expect(measure([2, 1, 0, 1]).slice(0, 2)).toEqual([4, 2]);
	expect(measure([2, 1, 0, 2])[0]).toBe(0);
	expect(measure([1, 2, 0, 2])).toEqual([0, 0, 8, 23]);
	expect(measure([1, 1, 1, 2])).toEqual([0, 0, 8, 21]);
});
it('retaining an old clone saves a lookup but sends ten wrong packages', () => {
	const kept = run('midnight-drop/2', [0, 0, 0, 1, 0]);
	const purged = run('midnight-drop/2', [0, 0, 0, 1, 1]);
	expect(kept.checks.map((c) => c.value)).toEqual([11, 1, 10, 7]);
	expect(purged.checks.map((c) => c.value)).toEqual([21, 2, 0, 7]);
	const stale = kept.marks.filter((m) => m.diagnosis);
	expect(stale).toHaveLength(10);
	expect(stale[0].diagnosis).toEqual({ pad: 3, summary: 'Kit 1 · /1 · Cached v1 · need v2' });
	expect(stale[0].input?.text).toContain('Save receipt · PostgreSQL v2');
	expect(purged.marks.some((m) => m.diagnosis)).toBe(false);
});

const [maker, hot] = juniorIndex.cards;
const cone = juniorIndex.extra!.get(maker)!;
for (const card of [maker, hot, cone]) {
	it(card.title + ' keeps requested IDs independent of storage and accepts any timely correct layout', () => {
		const pins = card === cone ? [2, 0, 0, 0, 0] : pathWins[card.id + '/' + card.goal];
		const r = juniorIndex.run(card, pins, 7143);
		expect(r.checks.every(passes)).toBe(true);
		expect(juniorIndex.run(card, card.start, 7143).checks.every(passes)).toBe(false);
		const alt = structuredClone(card);
		alt.id = alt.title = alt.brief = 'unrelated';
		for (const port of alt.sockets) {
			port.title = 'other';
			port.options = port.options.map(() => '-');
		}
		expect(juniorIndex.run(alt, pins, 7143)).toEqual(r);
		expect(juniorIndex.run({ ...alt, goals: [] }, pins, 7143).marks).toEqual(r.marks);
		const query = card.orders.find((order) => 'by' in order)!;
		const key = card.orders.indexOf(query);
		const pageFrom = (result: typeof r) =>
			result.marks.find((m) => m.key === key && m.op === 'reply' && m.pad === 0)!;
		const page = pageFrom(r);
		expect(page.request?.order.actual).toEqual([]);
		expect(page.order?.actual).toHaveLength(10);
		expect(page.order?.actual.map((part) => part.key)).toEqual(
			query.expected.map((row) => row.id + '/' + row.cone),
		);
		const reversed = alt.orders.map((o) => ('by' in o ? { ...o, expected: [...o.expected].reverse() } : o));
		const wrong = juniorIndex.run({ ...alt, orders: reversed }, pins, 7143);
		expect(pageFrom(wrong).order!.actual).toEqual(page.order!.actual);
		expect(pageFrom(wrong).slip!.complete).toBe(false);
		expect(wrong.checks.every(passes)).toBe(false);
	});
}
it('separates group, bucket count, lookup work, maintenance and cache validity', () => {
	const query = (pins: number[]) => juniorIndex.run(maker, pins, 7143);
	const slow = query([0, 0, 0, 0, 0]);
	expect(slow.review!.box.text).toContain('824 rows');
	expect(slow.review!.box.slip).toMatchObject({ complete: true, late: true });
	expect(query([1, 0, 0, 0, 0]).checks[0].value).toBeLessThan(24);
	expect(query([1, 0, 1, 0, 0]).checks.every(passes)).toBe(true);
	const split = query([1, 1, 0, 0, 0]);
	expect(split.review!.box.text).toContain('4 buckets · 40 rows');
	expect(split.review!.note).toContain('24 index writes');
	expect(juniorIndex.run(cone, [1, 1, 0, 0, 0], 7143).checks.every(passes)).toBe(false);
	for (const [shelf, purge, clones] of [
		[0, 0, 124],
		[1, 0, 81],
		[1, 1, 162],
	])
		expect(juniorIndex.run(hot, [1, 1, 0, shelf, purge], 7143).checks[1].value).toBe(clones);
});
