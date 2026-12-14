import { expect, it } from 'vitest';
import { Yard, type Level } from '../yard';
import { levels } from '../levels';
import type { DeliveryPolicy } from '../receipts';
import { describeTray } from '../inspection';

const board = levels[6];
function run(ack: DeliveryPolicy['ack'], die: DeliveryPolicy['die'], level: Level = board, step = 0, seed = 7143) {
	const y = new Yard(level, { ...level.start, delivery: { ack, die } }, seed);
	if (step) for (let now = step; now < level.duration; now += step) y.engine.advanceTo(now);
	y.engine.advanceTo(level.duration);
	return y;
}
it('grades credited rows per purchase and checks broker confirmation', () => {
	for (const ack of ['handoff', 'commit'] as const) {
		for (const die of ['append', 'group', 'once'] as const) {
			const y = run(ack, die);
			const stamps = y.book!.slips.map((s) => s.id);
			expect(stamps).toEqual(
				ack === 'handoff' ? [2] : die === 'group' ? [1] : die === 'append' ? [1, 2, 2] : [1, 2],
			);
			expect(y.won).toBe(ack === 'commit' && die === 'once');
			expect(y.trays.map((t) => t.receipt!.job.attempts)).toEqual(ack === 'commit' ? [2, 2] : [1, 1]);
			expect(y.trays[1].receipt!.failedAt).toBe(ack === 'commit' ? 491 : Infinity);
			expect(y.trays.every((t) => !t.receipt!.held)).toBe(true);
			expect(y.result.good).toBe(y.won ? 2 : 1);
		}
	}
	const bad = run('commit', 'append', { ...board, redelivery: { delay: 115, attempts: 1 } });
	expect(bad.won).toBe(false);
	expect(bad.trays[1].reason).toBe('Unconfirmed');
});
it('keeps the same work in the broker when the stamp is durable but its ACK never arrived', () => {
	const y = new Yard(board, { ...board.start, delivery: { ack: 'commit', die: 'once' } });
	const t = y.trays[1],
		r = t.receipt!;
	y.engine.advanceTo(533);
	expect(r.held).toBe(true);
	expect(y.book!.slips.map((s) => s.mark)).toEqual([0, 1]);
	expect(y.line.places[0].id).toBe(t.id);
	expect(y.line.places[0].delayed).toBe(true);
	expect(r.job.state).toBe('waiting');
	expect(y.nextPickup).toBe(606);
	expect(describeTray(y, t)).toContain('ACK lost');
	y.engine.advanceTo(607);
	expect(r.job.attempts).toBe(2);
	expect(r.job.state).toBe('working');
	expect(r.held).toBe(true);
	y.engine.advanceTo(723);
	expect(r.matched).toBe(t.id);
	expect(r.held).toBe(true);
	expect(r.count).toBe(1);
	y.engine.advanceTo(725);
	expect(r.ackAt).toBe(724);
	expect(r.job.state).toBe('done');
	expect(y.book!.slips.map((s) => s.at)).toEqual([301, 491]);
	y.engine.advanceTo(board.duration);
	expect(y.won).toBe(true);
	expect(y.trays.map((t) => t.end)).toEqual([349, 754]);
});
it('reuses the same operations for meter readings when a delayed retry is overtaken by a fresh reading', () => {
	const meter = {
		...board,
		title: 'Two readings',
		intro: 'One device',
		orders: board.orders.map((o, i) => ({ ...o, group: 47, at: 10 + 100 * i, key: 1 - i, limit: 680 })),
	};
	const clean = run('commit', 'once', meter, 3.7, 321);
	const copies = run('commit', 'append', meter);
	expect(clean.won).toBe(true);
	expect(clean.book!.slips.map((s) => s.id)).toEqual([2, 1]);
	expect(copies.book!.slips.map((s) => s.id)).toEqual([2, 1, 2]);
	expect(run('commit', 'group', meter).won).toBe(false);
	const fast = run('commit', 'once', { ...meter, title: 'Renamed', intro: 'Unused' });
	expect(fast.trays).toEqual(clean.trays);
	expect(fast.result).toEqual(clean.result);
	const stringent = run('commit', 'once', { ...meter, orders: meter.orders.map((o) => ({ ...o, limit: 30 })) });
	expect(stringent.won).toBe(false);
	expect(stringent.book!.slips).toEqual(clean.book!.slips);
	expect(stringent.trays.map((t) => t.end)).toEqual(clean.trays.map((t) => t.end));
});

it('explains a key collision even when the same attempt also loses its acknowledgement', () => {
	const y = new Yard(board, { ...board.start, delivery: { ack: 'commit', die: 'group' } });
	y.engine.advanceTo(533);
	expect(describeTray(y, y.trays[1])).toContain('Matched ticket 1 · ACK lost · 0 stamps');
});

it('can pass over a retry in a contested dispatch even when its admission rack is empty', () => {
	const mixed: Level = {
		...board,
		interval: 155,
		start: { ...board.start, policy: 'weighted', turns: [true] },
		orders: [
			{ ...board.orders[0], limit: 700 },
			{ ...board.orders[1], at: 100, urgent: true, fault: undefined },
		],
	};
	const y = new Yard(mixed, { ...mixed.start, delivery: { ack: 'commit', die: 'once' } });
	y.engine.advanceTo(202);
	expect(y.routed?.id).toBe(2);
	expect(y.routed?.passed).toBe(1);
	expect(y.nextPickup).toBe(356);
	y.engine.advanceTo(mixed.duration);
	expect(y.won).toBe(true);
	expect(y.book?.slips.map((s) => s.id)).toEqual([2, 1]);
});
