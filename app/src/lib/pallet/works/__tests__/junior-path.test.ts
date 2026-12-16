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

it('keeps a pool wait at the app and avoids assigning mixed waits to one machine', () => {
	const base = path('on-call/2');
	const card = { ...base, fixed: { ...base.fixed, pool: 1 } };
	const pooled = juniorPath.run(card, card.start, 7143);
	expect(pooled.marks.find((m) => m.slip?.late)?.diagnosis).toEqual({
		pad: 1, summary: 'Kit 4 · Pool wait 36 ms · 7 ms late',
	});
	const requests = card.load.requests.slice(0, 3).map((d) => ({ ...d, at: 0 }));
	const mixed = juniorPath.run({ ...card, load: { ...card.load, requests } }, [0, 0], 7143);
	expect(mixed.marks.some((m) => m.slip?.late)).toBe(true);
	expect(mixed.marks.some((m) => m.diagnosis)).toBe(false);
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
