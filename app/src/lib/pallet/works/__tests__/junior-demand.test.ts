import { expect, it } from 'vitest';
import { campaign } from '../course';
import { juniorFleet } from '../junior-fleet';
import { Playback, passes } from '../playback';

const target = (goal: number) => juniorFleet.cards.find((c) => c.id === 'shared-machine' && c.goal === goal)!;
const shift = (goal: number) => campaign.find((s) => s.key === 'kits/shared-machine/' + goal)!;
const choices = [1, 2, 4, 5, 10];

it('offers the same unit and copy stops on both boards', () => {
	for (const goal of [1, 2]) {
		expect(shift(goal).card.sockets.map((s) => s.podGauge)).toMatchObject([
			{ axis: 'units', stops: choices },
			{ axis: 'copies', stops: choices },
		]);
	}
});

it.each([
	{ units: 1, first: 11004, completed: [1, 2, 4, 5, 10] },
	{ units: 2, first: 8076, completed: [1, 2, 4, 5, 5] },
	{ units: 4, first: 6004, completed: [2, 4, 4, 4, 4] },
	{ units: 5, first: 5477, completed: [2, 4, 4, 4, 4] },
	{ units: 10, first: 4167, completed: [3, 3, 3, 3, 3] },
])('replays every copy count at $units units per Pod on the same ten-slot host', ({ units, first, completed }) => {
	for (const [i, desired] of choices.entries()) {
		const pins = [choices.indexOf(units), i];
		const urgent = juniorFleet.run(target(1), pins, 7143);
		const burst = juniorFleet.run(target(2), pins, 7143);
		const ready = Math.min(desired, Math.floor(10 / units));
		const pending = desired - ready;
		for (const [goal, receipt] of [[1, urgent], [2, burst]] as const) {
			expect(juniorFleet.run(target(goal), pins, 7143)).toEqual(receipt);
			expect(receipt.fitted![1].controller).toMatchObject([
				{ at: 0, desired, ready: 0, pending },
				{ at: 1000, desired, ready, pending },
			]);
			const pods = receipt.fitted![2].host!.placements.at(-1)!.pods;
			expect(pods.map((pod) => pod.units)).toEqual(Array(ready).fill(units));
			expect(receipt.marks.find((m) => m.stage === 'Result')?.at).toBe(first);
			expect(receipt.checks[1].value).toBe(6.2);
		}
		expect(urgent.checks[0].value).toBe(first);
		const delivery = urgent.marks[urgent.checks[0].focus!];
		if (units >= 4) expect(delivery.diagnosis).toBeUndefined();
		else expect(delivery.diagnosis).toEqual({
			pad: 2, summary: '1 Pod · 5 parts in ' + (first - 1004) + ' ms',
		});
		expect(urgent.checks.every(passes)).toBe(units >= 4);
		expect(burst.checks[0].value).toBe(completed[i]);
		expect(burst.checks.every(passes)).toBe(units === 1 && desired === 10);
		expect(burst.marks.filter((m) => m.stage === 'Result')).toHaveLength(completed[i]);
		expect(burst.marks.filter((m) => m.stage === 'Held')).toHaveLength(10 - completed[i]);
	}
});

it('dispatches the whole wave to ten one-unit workers, then leaves all ten Pods ready', () => {
	const play = new Playback(shift(2), [0, 4]);
	const [queue, scheduler, host] = play.stations;
	play.seek(1002);
	expect(queue.line.depth).toBe(0);
	expect(host.worker!.busy).toBe(0);
	play.seek(1004);
	const keys = Array.from({ length: 10 }, (_, i) => i + 1);
	expect(host.worker!.slots.map((m) => m?.key)).toEqual(keys);
	play.seek(11004);
	expect(host.worker!.busy).toBe(0);
	expect(scheduler.pods).toMatchObject({ ready: 10, pending: 0 });
	const results = play.receipt.marks.filter((m) => m.stage === 'Result' && m.at === 11004);
	expect(results.map((m) => m.key)).toEqual(keys);
});

it.each([
	{ goal: 1, waiting: 0, working: 1 },
	{ goal: 2, waiting: 8, working: 2 },
])('releases the parcel before the hop and signals completion only after service in goal $goal', ({
	goal, waiting, working,
}) => {
	// Two of four requested Pods fit. Readiness alone does not mean a worker has an order.
	const play = new Playback(shift(goal), [2, 2]);
	const [queue, scheduler, host] = play.stations;
	play.seek(1002);
	expect(scheduler.pods).toMatchObject({ ready: 2, pending: 2 });
	expect(queue.line.depth).toBe(waiting);
	expect(queue.line.lastDispatch).toBe(1000);
	expect(play.flights.visible.find((f) => f.mark.from === 0)).toMatchObject({ start: 1000, end: 1004 });
	expect(host.worker!.busy).toBe(0);
	play.seek(1004);
	expect(host.worker!.busy).toBe(working);
	expect(host.worker!.ratio).toBe(0);
	play.seek(6003);
	expect(host.worker!.ratio).toBeGreaterThan(0.9);
	expect(play.flights.visible.some((f) => f.mark.stage === 'Result')).toBe(false);
	play.seek(6004);
	expect(host.worker!.busy).toBe(0);
	expect(play.flights.visible.find((f) => f.mark.stage === 'Result')).toMatchObject({ start: 6004, end: 6004 });
	expect(scheduler.pods).toMatchObject({ ready: 2, pending: 2 });
});

it('keeps unfinished work in its actual Pod or in RabbitMQ at close and on rewind', () => {
	const play = new Playback(shift(2), [2, 2]);
	const [queue, , host] = play.stations;
	play.seek(12000);
	expect(queue.line.depth).toBe(4);
	expect(host.worker!.slots.map((m) => m?.key)).toEqual([5, 6]);
	expect(host.worker!.ratio).toBeGreaterThan(0);
	expect(host.worker!.ratio).toBeLessThan(1);
	const held = play.receipt.marks.filter((m) => m.stage === 'Held');
	expect(held.filter((m) => m.pad === 2).map((m) => m.key)).toEqual([5, 6]);
	expect(held.filter((m) => m.pad === 0).map((m) => m.key)).toEqual([7, 8, 9, 10]);
	const waits = play.receipt.marks.filter((m) => m.stage === 'Queued');
	expect(waits.map((m) => m.until)).toEqual([1000, 1000, 6004, 6004, 11008, 11008, 12000, 12000, 12000, 12000]);
	const depth = play.receipt.marks.filter((m) => m.pad === 0 && m.op === 'work');
	expect(depth.map((m) => [m.at, m.key])).toEqual([[1000, 8], [6004, 6], [11008, 4]]);
	play.seek(6006);
	expect(queue.line.depth).toBe(6);
	expect(queue.line.lastDispatch).toBe(6004);
	expect(host.worker!.busy).toBe(0);
	expect(play.flights.visible.find((f) => f.mark.from === 0)).toMatchObject({ start: 6004, end: 6008 });
	play.seek(6008);
	expect(host.worker!.slots.map((m) => m?.key)).toEqual([3, 4]);
});
