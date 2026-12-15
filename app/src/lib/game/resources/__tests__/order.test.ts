import { expect, it } from 'vitest';
import { inspectOrder, inspectPage, piece } from '../order';

it('requires the requested shapes, exact typed keys and quantities, independent of arrival order or source', () => {
	const order = [piece(1, 1), piece(1, 1), piece(2, 2)];
	const actual = [piece(2, 2, 1, 'cache'), piece(1, 1, 1, 'secondary'), piece(1, 1)];
	const check = inspectOrder(order, actual, 20, 20);
	expect(check.slip).toMatchObject({ complete: true, late: false, matched: 3 });
	expect(check.slip.lateByMs).toBeUndefined();
	expect(check.slip.bays.map((b) => b.via)).toEqual(['secondary', 'primary', 'cache']);
	expect(inspectOrder(order, actual.slice(0, 2)).slip.complete).toBe(false);
	expect(inspectOrder(order, [...actual, piece(0, 1)]).slip.complete).toBe(false);
	expect(inspectOrder(order, [piece(2, 2), piece(1, 1), piece(1, '1')]).slip.complete).toBe(false);
	expect(inspectOrder(order, actual, 20.01, 20).slip).toMatchObject({ complete: true, late: true });
	expect(inspectOrder(order, actual, 20.01, 20).slip.lateByMs).toBeCloseTo(0.01);
});
it('reserves exact copies before pairing old revisions', () => {
	const { slip, order, stale } = inspectOrder(
		[piece(1, 5, 2), piece(1, 5, 1)],
		[piece(1, 5), piece(1, 5, 3)],
	);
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

it('keeps delivery order and multiplicity for pages while loose parts still fit in any order', () => {
	const a = piece(2, 9),
		b = piece(2, 7, 3),
		c = piece(2, 7, 3, 'secondary');
	expect(inspectOrder([a, b], [c, a]).slip.complete).toBe(true);
	const swapped = inspectPage([a, b], [c, a]);
	expect(swapped.slip).toMatchObject({ matched: 0, complete: false });
	expect(swapped.order.wells.map((w) => w.actual)).toEqual([c, a]);
	expect(inspectPage([a, b], [a, c], 6, 5).slip).toMatchObject({ matched: 2, complete: true, late: true, lateByMs: 1 });
	expect(inspectPage([a, b], [a, a]).slip.complete).toBe(false);
	expect(inspectPage([b], [piece(2, 7, 2)]).stale).toEqual([0]);
	expect(inspectPage([b], [piece(2, '7', 3)]).slip.complete).toBe(false);
	expect(inspectPage([a], [a, c]).slip.extras).toEqual([2]);
	expect(inspectPage([a, b], [a]).order.wells[1].actual).toBeUndefined();
});
