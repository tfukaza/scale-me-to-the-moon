import { expect, it } from 'vitest';
import { messageHopMs } from '../../../game/traffic';
import { FlightTrace, trafficMarks } from '../flight-trace';
import { campaign } from '../course';
import { Playback } from '../playback';
import type { Mark, Receipt } from '../types';
import { builds } from './course-fixture';

const pace = { screenAt: (at: number) => at * 80, simulatedAt: (n: number) => n / 80 };
const packet: Mark = {
	pad: 1,
	from: 0,
	departed: 2,
	arrived: 12,
	at: 50,
	key: 20,
	op: 'work',
	text: 'Received',
};
function run(key: string) {
	return new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		builds[key],
	);
}

it('uses the recorded flight instead of assuming the last four milliseconds of a queue wait', () => {
	const trace = new FlightTrace([packet], pace);
	const [flight] = trace.legs;
	expect(flight).toMatchObject({ start: 2, end: 12, cable: 1, reverse: false });
	for (const t of [1, 7, 12, 15, 49, 50, 7, 2, 0]) {
		trace.seek(t);
		if (t < 2 || t >= 15) expect(trace.visible).toHaveLength(0);
		else {
			expect(trace.visible).toHaveLength(1);
			expect(trace.visible[0].elapsed).toBeCloseTo((messageHopMs * (t - 2)) / 10);
			expect(trace.visible[0].strength).toBe(0);
		}
	}
});

it('keeps distinct jobs with the same key while merging repeated references to one sampled transfer', () => {
	const other = { ...packet, deliveryId: 15 };
	const reverse: Mark = { ...packet, from: 1, pad: 0, op: 'reply' };
	const activity = [packet, other, reverse];
	const receipt: Receipt = {
		duration: 200,
		marks: [packet],
		checks: [],
		fitted: [{ activity }, { activity }],
	};
	const trace = new FlightTrace(trafficMarks(receipt), pace);
	expect(trace.legs.map((f) => f.mark)).toEqual([packet, other, reverse]);
	trace.seek(7);
	expect(trace.visible.map((f) => f.reverse)).toEqual([false, true]);
	trace.seek(8);
	expect(trace.visible).toHaveLength(2);
	expect(receipt.marks).toEqual([packet]);
});

it('keeps the cable dark until the simultaneous pickup, even just before arrival at a free slot', () => {
	const board = run('dispatch/1');
	for (const t of [999.999, 1000, 1001, 1500, 999, 1000]) {
		board.seek(t);
		const nozzles = board.flights.visible.filter((f) => f.mark.urgent && f.mark.from === 1);
		expect(nozzles.length).toBe(t === 1000 || t === 1001 ? 2 : 0);
		for (const leg of nozzles) {
			expect(leg.start).toBe(leg.end);
			expect(leg.elapsed).toBeGreaterThanOrEqual(messageHopMs);
			expect(leg.strength).toBeGreaterThan(0);
		}
	}
});

it('shows unsampled builds and both acknowledgements without letting the ACK consume a queued job', () => {
	const board = run('video-site/2');
	const legs = board.flights.legs.filter((f) => f.mark.deliveryId !== undefined);
	const work = legs.filter((f) => f.mark.from === 3 && f.mark.pad === 4);
	expect(work).toHaveLength(72);
	const first = work[0];
	expect(first.mark.key).toBe(265);
	expect(first.start).toBe(first.end);
	expect(first.start).toBeCloseTo(422.136);
	const id = first.mark.deliveryId;
	const group = legs.filter((f) => f.mark.deliveryId === id);
	expect(group).toHaveLength(5);
	expect(group.map((f) => f.cable).sort((a, b) => a - b)).toEqual([1, 1, 13, 13, 34]);
	board.seek(first.start - 0.1);
	expect(board.flights.visible).not.toContain(first);
	board.seek(first.start);
	expect(board.flights.visible).toContain(first);
	const second = work.find((f) => !board.receipt.marks.includes(f.mark))!;
	board.seek(second.start);
	expect(board.flights.visible).toContain(second);
	expect(board.stations[3].line.lastDispatch).toBeCloseTo(second.start);
	const surge = campaign.find((s) => s.key === 'kits/video-site/6')!;
	const slow = new Playback(surge, surge.card.start);
	const held = slow.flights.legs.find(
		(f) => f.cable === 34 && f.mark.key === 944 && f.start > 879 && f.start < 880,
	)!;
	const ack = slow.flights.legs.find(
		(f) => f.mark.deliveryId === held.mark.deliveryId && f.reverse && f.cable === 13,
	)!;
	expect(ack.end).toBeLessThan(held.start);
	slow.seek(ack.end);
	expect(slow.stations[3].line.depth).toBeGreaterThan(0);
	expect(slow.flights.visible).not.toContain(held);
	slow.seek(held.start);
	expect(slow.flights.visible).toContain(held);
});

it('separates overlapping directions but never splits a strand merely because the plug is still glowing', () => {
	const back: Mark = { ...packet, from: 1, pad: 0, op: 'reply' };
	const test = (departed: number, arrived: number) =>
		new FlightTrace([packet, { ...back, departed, arrived }], pace);
	expect([...test(12, 16).duplex]).toEqual([]);
	expect([...test(4, 4).duplex]).toEqual([]);
	expect([...test(4, 8).duplex]).toEqual([1]);
	expect([...test(11, 15).duplex]).toEqual([1]);
	const burst = run('viral-link/2');
	for (const t of [860, 1860, 860]) {
		burst.seek(t);
		expect(burst.flights.duplex.has(13)).toBe(true);
		const active = burst.flights.visible.filter((f) => f.cable === 13 && f.end > t);
		expect(new Set(active.map((f) => f.reverse))).toEqual(new Set([true, false]));
	}
});
