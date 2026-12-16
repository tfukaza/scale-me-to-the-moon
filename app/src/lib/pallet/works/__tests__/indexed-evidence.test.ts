import { expect, it } from 'vitest';
import { juniorIndex } from '../junior-index';
import { evidence, passes } from '../playback';

const [, burst] = juniorIndex.cards;
const run = (shelf: number, evict: number) => juniorIndex.run(burst, [1, 1, 0, shelf, evict], 7143);

it('traces each late lookup to its own disk admission in a burst of identical IDs', () => {
	const { marks, checks } = run(0, 0);
	expect(checks[1].value).toBe(124);
	const first = marks[checks[1].focus!];
	expect(first.at).toBe(1114);
	expect(first.request?.at).toBe(911);
	expect(first.pad).toBe(0);
	expect(first.diagnosis?.pad).toBe(2);
	expect(evidence(first)).toBe('ID 61 · Shard 1 wait 183 ms · 3 ms late');
	const replies = marks.filter((m) => m.pad === 0 && m.request?.address === '61');
	const index = replies.indexOf(first);
	expect(replies[index - 1].diagnosis).toBeUndefined();
	expect(evidence(replies[index + 1])).toBe('ID 61 · Shard 1 wait 186 ms · 6 ms late');
	expect(replies.filter((m) => m.diagnosis)).toHaveLength(38);
});

it('distinguishes a stale hit from a late response and reviews reuse of the edited blueprint', () => {
	const kept = run(1, 0);
	expect(kept.checks[1].value).toBe(81);
	const stale = kept.marks[kept.checks[1].focus!];
	expect(stale.at).toBe(1817);
	expect(stale.slip).toMatchObject({ complete: false, late: false });
	expect(stale.diagnosis).toEqual({ pad: 3, summary: 'ID 61 · Redis v1 · need v2' });
	const cleared = run(1, 1);
	expect(cleared.checks.every(passes)).toBe(true);
	expect(cleared.marks.some((m) => m.diagnosis)).toBe(false);
	const box = cleared.review!.box;
	expect(box.request?.at).toBe(1850);
	expect(box.at).toBe(1867);
	expect(box.order?.actual).toMatchObject([{ key: '61/5', revision: 2, via: 'cache' }]);
	expect(cleared.review!.note).toBe('ID 61 · Redis v2 · 17 ms · 25 index writes · 160 cache hits');
});

it('preserves the page review when the edit is followed by a lone cache miss', () => {
	const card = { ...burst, orders: burst.orders.filter((o) => o.at <= 1800) };
	const r = juniorIndex.run(card, [1, 1, 0, 1, 1], 4919);
	expect(r.marks.find((m) => m.request?.at === 1800)?.order?.actual[0].via).toBe('primary');
	expect(r.review!.box.order?.actual).toHaveLength(10);
});

it('charges each ID hit and serializes a burst behind the completing fill', () => {
	const expected = burst.initial[61];
	// A cold lookup at 0 takes 1 ms at Redis, 4 on disk and 1 to
	// publish the copy. Three more visits reach Redis at fill commit.
	const orders = [0, 14, 14, 14].map((at) => ({ at, id: expected.id, expected }));
	const result = juniorIndex.run({ ...burst, orders }, [1, 1, 0, 1, 1], 4919);
	const visits = result.marks.filter((m) => m.cacheWork);
	expect(visits.map((m) => [m.op, m.cacheWork!.start, m.cacheWork!.end])).toEqual([
		['read', 8, 9],
		['copy', 21, 22],
		['read', 22, 23],
		['read', 23, 24],
		['read', 24, 25],
	]);
	expect(result.marks.filter((m) => m.pad === 3 && m.op === 'wait').map((m) => m.until)).toEqual([23, 24]);
	expect(result.marks.filter((m) => m.pad === 0).map((m) => m.at)).toEqual([30, 31, 32, 33]);
	const purge = run(1, 1).marks.find((m) => m.purge)!;
	expect(purge).toMatchObject({ at: 1445, arrived: 1444, cacheWork: { start: 1444, end: 1445 } });
});

it('does not blame contention if the service and round trip alone exceed the deadline', () => {
	const short = juniorIndex.run({ ...burst, limit: 19 }, burst.start, 7143);
	const reply = short.marks.find((m) => m.pad === 0 && m.request?.at === 911)!;
	expect(reply.slip?.lateByMs).toBe(184);
	expect(reply.diagnosis).toBeUndefined();
});

it('queues independent page merges on Node after their four disk lanes finish', () => {
	const initial = burst.initial.slice(0, 1);
	const page = { at: 0, by: 'maker' as const, value: initial[0].maker, take: 1, expected: initial };
	const card = { ...burst, initial, orders: [page, page], limit: 30 };
	const result = juniorIndex.run(card, [1, 1, 1, 0, 0], 4919);
	const steps = result.marks.filter((m) => m.pad === 1 && m.op !== 'work');
	expect(steps.map((m) => [m.op, m.at, m.until])).toEqual([
		['reply', 15, 23],
		['wait', 18, 23],
		['reply', 23, 31],
	]);
	expect(result.marks.filter((m) => m.slip).map((m) => m.slip?.late)).toEqual([false, true]);
	const one = juniorIndex.run(card, [1, 0, 1, 0, 0], 4919);
	expect(one.marks.filter((m) => m.slip).map((m) => m.slip?.late)).toEqual([false, false]);
});
