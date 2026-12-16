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
	expect(stale.at).toBe(1816);
	expect(stale.slip).toMatchObject({ complete: false, late: false });
	expect(stale.diagnosis).toEqual({ pad: 3, summary: 'ID 61 · Redis v1 · need v2' });
	const cleared = run(1, 1);
	expect(cleared.checks.every(passes)).toBe(true);
	expect(cleared.marks.some((m) => m.diagnosis)).toBe(false);
	const box = cleared.review!.box;
	expect(box.request?.at).toBe(1850);
	expect(box.at).toBe(1866);
	expect(box.order?.actual).toMatchObject([{ key: '61/5', revision: 2, via: 'cache' }]);
	expect(cleared.review!.note).toBe('ID 61 · Redis v2 · 16 ms · 25 index writes · 160 cache hits');
});

it('preserves the page review when the edit is followed by a lone cache miss', () => {
	const card = { ...burst, orders: burst.orders.filter((o) => o.at <= 1800) };
	const r = juniorIndex.run(card, [1, 1, 0, 1, 1], 4919);
	expect(r.marks.find((m) => m.request?.at === 1800)?.order?.actual[0].via).toBe('primary');
	expect(r.review!.box.order?.actual).toHaveLength(10);
});

it('does not blame contention if the service and round trip alone exceed the deadline', () => {
	const short = juniorIndex.run({ ...burst, limit: 19 }, burst.start, 7143);
	const reply = short.marks.find((m) => m.pad === 0 && m.request?.at === 911)!;
	expect(reply.slip?.lateByMs).toBe(184);
	expect(reply.diagnosis).toBeUndefined();
});
