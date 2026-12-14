import { expect, it } from 'vitest';
import { inspectOrder, piece } from '../order';

it('requires the requested shapes, exact typed keys and quantities, independent of arrival order or source', () => {
	const order = [piece(1, 1), piece(1, 1), piece(2, 2)];
	const actual = [piece(2, 2, 1, 'cache'), piece(1, 1, 1, 'secondary'), piece(1, 1)];
	const check = inspectOrder(order, actual, 20, 20);
	expect(check.slip).toMatchObject({ complete: true, late: false, matched: 3 });
	expect(check.slip.bays.map((b) => b.via)).toEqual(['secondary', 'primary', 'cache']);
	expect(inspectOrder(order, actual.slice(0, 2)).slip.complete).toBe(false);
	expect(inspectOrder(order, [...actual, piece(0, 1)]).slip.complete).toBe(false);
	expect(inspectOrder(order, [piece(2, 2), piece(1, 1), piece(1, '1')]).slip.complete).toBe(false);
	expect(inspectOrder(order, actual, 20.01, 20).slip).toMatchObject({ complete: true, late: true });
});
it('reserves exact copies before pairing old revisions', () => {
	const { slip, order, stale } = inspectOrder([piece(1, 5, 2), piece(1, 5, 1)], [piece(1, 5), piece(1, 5, 3)]);
	expect(slip.matched).toBe(1);
	expect(stale).toEqual([0]);
	expect(order.wells.map((w) => w.actual?.revision)).toEqual([3, 1]);
	expect(slip.complete).toBe(false);
});
it('a correct refusal keeps the tray empty, a leak leaves a surplus part', () => {
	expect(inspectOrder([], []).slip.complete).toBe(true);
	const { order, slip } = inspectOrder([], [piece(2, 'permit')]);
	expect(slip.complete).toBe(false);
	expect(slip.extras).toEqual([2]);
	expect(order.wells[0]).toMatchObject({ fits: false, actual: { key: 'permit' } });
	expect(() => piece(6, 0)).toThrow();
});
