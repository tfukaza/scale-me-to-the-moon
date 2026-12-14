import { expect, it } from 'vitest';
import { levels } from '../levels';
import { describeTray, dispatchLabel, pickupSnapshot, pickupAt, reviewPickup } from '../inspection';
import { Yard } from '../yard';
import { grippedTurn, wheelFrame } from '../wheel';
import frames from '../wheel.json';

const level = levels[4];
function play(bits: number) {
	return new Yard(level, { ...level.start, turns: [0, 1, 2].map((n) => !!(bits & (1 << n))) });
}

it('stops on the contest that cost the waiting ticket its deadline, even if its own delivery bypassed the wheel', () => {
	const late = play(7);
	late.engine.advanceTo(level.duration);
	const ticket = late.trays[1];
	expect(ticket.turn).toBe(-1);
	expect(ticket.queued).toBe(365);
	expect(ticket.end - ticket.order.at).toBe(549);
	expect(late.result.good).toBe(7);
	const at = pickupAt(reviewPickup(late, ticket).dispatched);
	expect(at).toBe(268);
	const original = play(7);
	const edited = play(3);
	for (const y of [original, edited]) y.engine.advanceTo(at);
	expect(dispatchLabel(original.routed)).toBe('Turn 3 → Rush #7');
	expect(original.trays[1].stage).toBe('sort');
	expect(describeTray(original, original.trays[1])).toContain('222 ms waiting');
	expect(dispatchLabel(edited.routed)).toBe('Turn 3 → Regular #2');
	expect(edited.trays[1].stage).toBe('forward');
	expect(describeTray(edited, edited.trays[1])).toContain('Picked after 215 ms');
	original.engine.advanceTo(level.duration);
	expect(original.trays).toEqual(late.trays);
	edited.engine.advanceTo(level.duration);
	expect(edited.trays[1].queued).toBe(215);
	expect(edited.trays[1].end - ticket.order.at).toBe(399);
	expect(edited.result.good).toBe(8);
	expect(reviewPickup(edited, edited.trays[1])).toBe(edited.trays[1]);
});

it('steps every wheel through all admissions, grips and releases without changing an outcome', () => {
	for (let bits = 0; bits < 8; bits++) {
		const y = play(bits);
		const direct = play(bits);
		direct.engine.advanceTo(level.duration);
		let index = 0;
		for (let i = 0; i < 8; i++) {
			const at = y.nextPickup;
			expect(at).toBe(36 + 75 * i);
			const before = wheelFrame(y, false);
			y.engine.advanceTo(pickupAt(at));
			const job = y.routed!;
			expect(job.dispatched).toBe(at);
			expect(wheelFrame(y, false)).toEqual(before);
			if (job.turn >= 0) {
				expect(job.turn).toBe(index);
				expect(job.order.urgent).toBe(y.layout.turns![index]);
				expect(job.passed).toBe(y.racks[job.order.urgent ? 0 : 1][0].id);
				index = (index + 1) % 3;
			} else expect(dispatchLabel(job)).toContain('held');
			expect(y.nextTurn).toBe(index);
			const receipt = pickupSnapshot(y);
			expect(receipt.available).toBe(i < 7);
			if (receipt.available) {
				expect(receipt.tip).toContain('slot ' + (index + 1));
				expect(receipt.tip).toContain(job.turn === -1 ? 'Only one deck' : 'Both decks');
			}
			const mask = ((bits | (bits << 3)) >> index) & 7;
			const settled = frames[mask][0];
			expect(grippedTurn(y)).toBe(job.turn);
			expect(wheelFrame(y, true)).toEqual(before);
			y.engine.advanceTo(at + 24);
			expect(grippedTurn(y)).toBe(-1);
			expect(wheelFrame(y, true)).toEqual(settled);
			if (job.turn < 0) expect(wheelFrame(y, false)).toEqual(before);
			else expect(wheelFrame(y, false)).not.toEqual(before);
			y.engine.advanceTo(at + 40);
			expect(wheelFrame(y, false)).toEqual(settled);
		}
		expect(y.nextPickup).toBe(Infinity);
		y.engine.advanceTo(level.duration);
		expect(y.result).toEqual(direct.result);
		expect(y.trays).toEqual(direct.trays);
	}
});

it('follows an idle gap and swapped class assignments without fabricating another pickup', () => {
	const other = {
		...level,
		orders: level.orders.slice(0, 3).map((o, i) => ({ ...o, at: [0, 300, 301][i], urgent: i === 1 })),
	};
	const y = new Yard(other, other.start);
	y.engine.advanceTo(pickupAt(y.nextPickup));
	expect(y.nextPickup).toBe(336);
	y.engine.advanceTo(pickupAt(y.nextPickup));
	expect(y.routed?.id).toBe(2);
	expect(y.routed?.turn).toBe(-1);
	expect(y.nextPickup).toBe(411);
	y.engine.advanceTo(pickupAt(y.nextPickup));
	expect(y.routed?.id).toBe(3);
	expect(y.nextTurn).toBe(0);
	expect(y.nextPickup).toBe(Infinity);
});

it('keeps the change in wait visible when a different pin moves the selected ticket into service earlier', () => {
	const late = play(1);
	late.engine.advanceTo(level.duration);
	const at = pickupAt(reviewPickup(late, late.trays[6]).dispatched);
	expect(at).toBe(418);
	const original = play(1);
	const edited = play(5);
	for (const y of [original, edited]) y.engine.advanceTo(at);
	expect(describeTray(original, original.trays[6])).toContain('322 ms waiting');
	expect(describeTray(edited, edited.trays[6])).toContain(
		'Picked after 240 ms · A · PostgreSQL · Reading original',
	);
});
