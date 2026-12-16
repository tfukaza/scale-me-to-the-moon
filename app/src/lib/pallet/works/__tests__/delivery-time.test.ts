import { expect, it } from 'vitest';
import { requestSlip } from '../../../game/resources/order';
import { campaign } from '../course';
import { crafting } from '../crafting';
import { deliveryTime } from '../delivery-time';
import { Playback } from '../playback';
import type { Mark } from '../types';
import { lineWins } from './junior-line-fixture';

it('measures Address rush from each order, including the final wave and the first late cone', () => {
	const shift = campaign.find((s) => s.key === 'kits/night/3')!;
	const unlimited = new Playback(shift, shift.card.start);
	const limited = new Playback(shift, [2, 1, 1, 1, 2]);
	expect(unlimited.receipt.checks.map((c) => c.value)).toEqual([8, 11, 90, 0]);
	expect(limited.receipt.checks.map((c) => c.value)).toEqual([8, 11, 60, 20]);
	const late = unlimited.receipt.marks[unlimited.problem];
	expect(late.slip?.lateByMs).toBe(656);
	expect(deliveryTime(late, shift.card.pads[late.pad].kind)).toBe('in 856 ms');
	const reviewed = limited.receipt.marks[limited.resultBox];
	expect(reviewed).toMatchObject({ at: 1176, request: { at: 1000 }, slip: { late: false } });
	const last = limited.receipt.marks.findLast((m) => m.slip && m.request?.object === 'Blueprint')!;
	expect(last.at).toBe(10176);
	for (const mark of [reviewed, last])
		expect(deliveryTime(mark, shift.card.pads[mark.pad].kind)).toBe('in 176 ms');
});

it('keeps internal work, unanswered orders and events without a dispatch on the timeline', () => {
	const reply: Mark = { at: 1176, op: 'reply', key: 1, pad: 0, text: '' };
	expect(deliveryTime(reply, 'client')).toBe('at 1176 ms');
	const mark = { ...reply, request: requestSlip(1000, 'Read', 'Blueprint', 'C') };
	expect(deliveryTime(mark, 'worker')).toBe('at 1176 ms');
	expect(deliveryTime({ ...mark, op: 'drop', stage: 'Held' }, 'client')).toBe('at 1176 ms');
	expect(deliveryTime({ ...mark, roundTripMs: 0 }, 'client')).toBe('in 0 ms');
});

it('uses measured crafting trips when a model has no request slip', () => {
	const run = crafting.run(crafting.cards[0], [0, 0, 0, 0], 7143);
	const trips = run.marks.filter((m) => m.pad === 0 && m.op === 'reply' && m.key > 0);
	expect(trips.map((m) => deliveryTime(m, 'client'))).toEqual([
		'in 56 ms', 'in 80 ms', 'in 104 ms', 'in 128 ms', 'in 152 ms', 'in 176 ms',
	]);
});

it('keeps discovery delay separate from the duration of the last status check', () => {
	const shift = campaign.find((s) => s.key === 'kits/upload-intake/2')!;
	const receipt = shift.measure(lineWins['upload-intake/2']);
	const last = receipt.review!.box;
	expect(last.at - last.request!.at).toBeCloseTo(59.68);
	expect(last.deliverySummary).toBe('Ada · Last judge saw Done after 337 ms');
	expect(receipt.marks.some((m) => m.deliverySummary && m.stage !== 'Result')).toBe(false);
});
