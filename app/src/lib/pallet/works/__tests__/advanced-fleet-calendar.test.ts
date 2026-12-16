import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';

function billAtClose(id: string, goal: number, pins: number[]) {
	const shift = campaign.find((s) => s.card.id === id && s.card.goal === goal)!;
	const play = new Playback(shift, pins);
	const { checks, marks, duration } = play.receipt;
	const cost = checks.at(-1)!;
	const bill = marks[cost.focus!];
	expect(bill.at).toBe(duration);
	expect(shift.card.pads[bill.pad].name).toBe('Billing');
	expect(bill.order).toBeUndefined();
	if (!play.passed) expect(play.problem).toBe(cost.focus);
	play.seek(duration, cost.focus);
	expect(play.chosen).toBe(bill);
	play.seek(duration - 1);
	expect(play.chosen).toBeUndefined();
	expect(play.at(duration - 1)).toBeLessThan(cost.focus!);
	return { cost, bill, marks, passed: play.passed };
}

it('traces the mean across three forecasts even when a single bill exceeds the budget', () => {
	const warm = billAtClose('capacity-plan', 3, [2, 3, 0, 0, 2, 1, 2]);
	expect(warm.passed).toBe(false);
	expect(warm.cost).toMatchObject({ value: 9062.3333333, target: 8900 });
	expect(warm.bill.text).toBe('Mean 9062.33 cr · Expected 8634 · Slow 7862 · Rapid 10691');
	expect(warm.marks.filter((m) => m.pad === warm.bill.pad && m.op === 'write')).toHaveLength(3);
	const elastic = billAtClose('capacity-plan', 3, [0, 3, 0, 0, 2, 1, 2]);
	expect(elastic.passed).toBe(true);
	expect(elastic.bill.text).toBe('Mean 7617.67 cr · Expected 7302 · Slow 5370 · Rapid 10181');
});

it('uses the highest bill when each service forecast has to fit the budget', () => {
	const overtime = billAtClose('live-sports', 1, [1, 5, 3, 3, 4, 1, 2, 1]);
	expect(overtime.passed).toBe(false);
	expect(overtime.cost).toMatchObject({ value: 1831, target: 1500 });
	expect(overtime.bill.text).toBe('Highest 1831 cr · Expected 1559 · Overtime 1831');
});

it('retains the transfers and outstanding balance on a single forecast', () => {
	const renewed = billAtClose('cloud-migration', 1, [0, 3, 1, 2, 1]);
	expect(renewed.passed).toBe(false);
	expect(renewed.bill.op).toBe('write');
	expect(renewed.bill.text).toContain('14199.42 cr · 1526.42 transfer · 1394 unused · 1400 outstanding');
});
