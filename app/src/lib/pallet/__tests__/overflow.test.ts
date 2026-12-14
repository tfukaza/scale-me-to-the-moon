import { it, expect } from 'vitest';
import { levels } from '../levels';
import { Yard } from '../yard';

it('separates dropped requests from a slow successful read', () => {
	const l = levels[1];
	const small = new Yard(l, l.start);
	small.engine.advanceTo(419);
	expect(small.waiting[0].map((t) => t.id)).toEqual([6, 7]);
	small.engine.advanceTo(421);
	expect(small.trays[7].droppedAt).toBe(420);
	expect(small.waiting[0].map((t) => t.id)).toEqual([6, 7]);
	small.engine.advanceTo(l.duration);
	const deep = new Yard({ ...l, buffer: 3 }, l.start);
	deep.engine.advanceTo(l.duration);
	expect(small.trays[7].reason).toBe('Dropped · buffer full');
	expect(small.trays[7].actual).toBe(0);
	expect(deep.trays[7].reason).toBe('Late');
	expect(deep.trays[7].actual).toBe(1);
	expect(small.result.good).toBe(2);
	expect(deep.result.good).toBe(2);
});
it('rejects a write before mutation when a newsroom has no spare queue slots', () => {
	const l = levels[2];
	const y = new Yard({ ...l, buffer: 0, orders: [l.orders[1], { ...l.orders[0], at: 51 }] }, l.start);
	y.engine.advanceTo(l.duration);
	expect(y.trays[1].droppedAt).toBeDefined();
	expect(y.shelves[0][0].version).toBe(1);
});
it('hands off the actual rush ticket while the lower deck holds its queue', () => {
	const l = levels[4];
	const y = new Yard(l, { ...l.start, turns: [true, true, false] });
	y.engine.advanceTo(110);
	const [regular, rush] = y.decks;
	expect(regular.depth).toBe(3);
	expect(rush.depth).toBe(4);
	expect(rush.places[0].id).toBe(5);
	y.engine.advanceTo(112);
	expect(rush.departures[0].id).toBe(5);
	expect(rush.depth).toBe(3);
	expect(regular.depth).toBe(3);
	expect(regular.departureCount).toBe(0);
	expect(rush.places[0].id).toBe(6);
	y.engine.advanceTo(l.duration);
	expect(regular.depth + rush.depth).toBe(0);
});
