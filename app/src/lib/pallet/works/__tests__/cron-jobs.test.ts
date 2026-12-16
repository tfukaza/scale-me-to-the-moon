import { expect, it } from 'vitest';
import { cronLab, playable, urlFor } from '../catalog';
import { cronJobs } from '../cron-jobs';
import { passes, Playback } from '../playback';

const [flight, split, inspection] = cronLab;
const batch = [7, 1, 1, 0, 0, 1];
const fast = [2, 1, 0, 5, 2, 1];
const cheap = [1, 1, 1, 6, 2, 2];
const grouped = [3, 1, 1, 4, 2, 2];
const measure = (goal: number, pins: number[]) => cronLab[goal - 1].measure(pins).checks.map((c) => c.value);

it('keeps the two timers through every handoff and grades the deliveries on both seeds', () => {
	expect(cronLab).toHaveLength(3);
	for (const [i, shift] of cronLab.entries()) {
		expect(playable).toContain(shift);
		expect(urlFor(shift)).toBe('?chapter=cron-jobs&goal=' + (i + 1));
		expect(shift.card.sockets).toBe(flight.card.sockets);
		const win = [batch, fast, cheap][i];
		for (const pins of [shift.card.start, win]) {
			const receipt = shift.measure(pins);
			expect(receipt.checks.every(passes)).toBe(pins === win);
			expect(shift.measure(pins, 7143)).toEqual(receipt);
			expect(shift.measure(pins, 4919)).toEqual(receipt);
			const shipments = receipt.marks.filter((m) => m.slip);
			expect(shipments).toHaveLength(cronJobs.cards[i].pickups.length);
			expect(shipments.filter((m) => m.slip?.complete).length).toBe(receipt.checks[0].value);
			expect(shipments.every((m) => m.request?.order.actual.length === 0)).toBe(true);
		}
	}
	expect(measure(2, batch)).toEqual([0, 1200]);
	expect(measure(3, fast)).toEqual([4, 2000]);
});

it('separates dispatch, the point-in-time read, publication and customer pickup on rewind', () => {
	const play = new Playback(flight, flight.card.start);
	const r = play.receipt;
	const dispatch = r.fitted![2].dispatches!;
	expect(dispatch.map((i) => r.marks[i].at)).toEqual([0, 1000, 2000, 3000]);
	expect(r.fitted![4].dispatches).toEqual([]);
	expect(r.stops!.slice(0, 3).map((i) => r.marks[i].at)).toEqual([0, 328, 561]);
	const first = r.marks[play.boxes[0]];
	expect(first.order?.actual.map((p) => p.revision)).toEqual([1, 1, 1]);
	expect(first.order?.wanted.map((p) => p.revision)).toEqual([2, 2, 2]);
	expect(first.text).toContain('from 8 ms, cached at 328 ms');
	play.seek(1001);
	expect(play.delivered).toBe(first);
	expect(play.box).toBe(r.marks[dispatch[1]]);
	play.seek(330);
	expect(play.delivered).toBeUndefined();
	expect(play.box?.stage).toBe('Stored');
	play.seek(0, dispatch[0]);
	expect(play.box?.request?.order.actual.map((p) => p.key)).toEqual(['X', 'B', 'T']);
	expect(play.box?.slip).toBeUndefined();
	expect(flight.measure([7, 2, 1, 0, 0, 1]).review?.note).toContain('reached Redis at 628 ms');
	expect(measure(1, batch)).toEqual([4, 1200]);
	expect(measure(1, [0, 2, 0, 0, 3, 1])).toEqual([0, 0]);
});

it('changes the offered work without changing the customer contracts', () => {
	const requests = (pins: number[]) =>
		split
			.measure(pins)
			.marks.filter((m) => m.slip)
			.map((m) => m.request);
	expect(requests(fast)).toEqual(requests(batch));
	expect(measure(2, [2, 1, 1, 5, 2, 1])).toEqual([8, 1440]);
	expect(measure(2, fast)).toEqual([12, 2000]);
	expect(measure(2, [2, 1, 0, 5, 2, 0])).toEqual([12, 2880]);
	const saturated = split.measure([7, 1, 0, 7, 0, 0]);
	expect(saturated.duration).toBe(4829);
	expect(saturated.marks.filter((m) => m.op === 'copy')).toHaveLength(16);
	expect(saturated.checks.map((c) => c.value)).toEqual([0, 4800]);
	expect(saturated.review?.note).toContain('longest wait 850 ms');
});

it('identifies repeat polls and accepts a queue when all eight inspectors see the correct stage', () => {
	const redundant = new Playback(inspection, [1, 1, 1, 6, 2, 1]);
	expect(redundant.passed).toBe(false);
	expect(redundant.receipt.review?.note).toContain('8/8 current');
	expect(redundant.receipt.marks[redundant.problem].text).toContain('2 unchanged');
	expect(measure(3, cheap)).toEqual([8, 1000]);
	expect(measure(3, grouped)).toEqual([8, 1160]);
	const r = inspection.measure(grouped);
	expect(r.review?.note).toContain('longest wait 73 ms');
	expect(r.marks.find((m) => m.at === 533 && m.op === 'copy')?.order?.actual[0]).toMatchObject({
		key: 'T',
		revision: 2,
	});
	expect(r.review?.box.text).toContain('ready');
	expect(r.review?.box.request?.object).toBe('Receipt');
	expect(measure(3, [3, 1, 1, 4, 3, 2])).toEqual([6, 1160]);
});

it('keeps story, menu names and CPU thresholds out of execution', () => {
	const card = cronJobs.cards[2];
	const r = cronJobs.run(card, cheap, 7143);
	const renamed = {
		...card,
		id: 'elsewhere',
		title: 'Example',
		lesson: 'Other',
		brief: 'Other',
		pads: card.pads.map((p) => ({ ...p, name: 'Machine' })),
		sockets: card.sockets.map((s) => ({
			...s,
			title: 'Control',
			options: s.options.map((_, i) => String(i)),
		})),
	};
	expect(cronJobs.run(renamed, cheap, 7143)).toEqual(r);
	const tight = cronJobs.run(
		{ ...card, goals: [card.goals[0], ['cpu', 'Cost', 999, true, 'ms']] },
		cheap,
		7143,
	);
	expect(tight.checks.every(passes)).toBe(false);
	expect(tight.marks).toEqual(r.marks);
	expect(tight.review).toEqual(r.review);
	expect(tight.duration).toBe(r.duration);
	expect(tight.checks.map((c) => c.value)).toEqual(r.checks.map((c) => c.value));
});

it('meters database snapshots, cache publication and pickup per requested stamp', () => {
	const r = flight.measure(batch);
	const read = r.marks.find((m) => m.pad === 5 && m.op === 'read')!;
	const publish = r.marks.find((m) => m.op === 'copy')!;
	const pickup = r.marks.find((m) => m.pad === 1 && m.op === 'read')!;
	expect([read.at, read.until]).toEqual([158, 167]);
	expect(publish.cacheWork).toEqual({ start: 475, end: 478 });
	expect(publish.at).toBe(478);
	expect(pickup.cacheWork).toEqual({ start: 554, end: 557 });
	expect(r.marks.find((m) => m.slip)?.at).toBe(561);
});
