import { expect, it } from 'vitest';
import { ConfirmationJoin, Continuations, deliveryGroup } from '../workflow';

it('groups independently from delivery identity', () => {
	expect(['Job ID','One group','Order ID'].map(mode => deliveryGroup(mode, 7, 13))).toEqual([13,0,7]);
});

it('holds a continuation until success and drops a failed one', () => {
	const chain = new Continuations<{ eligible: number; terminal?: string }>();
	const a = { eligible: 0 }, b = { eligible: 0 };
	chain.hold(1, a);
	chain.hold(2, b);
	expect(a.eligible).toBe(Infinity);
	chain.resolve(1, true, 3000);
	chain.resolve(2, false, 3000);
	expect(a.eligible).toBe(3000);
	expect(b).toEqual({ eligible: Infinity, terminal: 'Cancelled' });
});

it.each([true,false])('joins either order of confirmations once, persistent = %s', persistent => {
	const join = new ConfirmationJoin(persistent);
	const stock = { at: 0, key: 1, field: 'Stock' } as const;
	const payment = { at: 1, key: 1, field: 'Payment' } as const;
	expect(join.commit(stock)).toBe(false);
	expect(join.commit(stock)).toBe(false);
	expect(join.commit({ ...payment, key: 2 })).toBe(false);
	join.restart();
	expect(join.commit(payment)).toBe(persistent);
	expect(join.commit(stock)).toBe(!persistent);
	expect(join.commit(payment)).toBe(false);
});
