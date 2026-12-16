import { expect, it } from 'vitest';
import { piece } from '../../../game/resources/order';
import { kitShifts } from '../catalog';
import { juniorLine } from '../junior-line';
import { Playback } from '../playback';

const outage = kitShifts.find((s) => s.key === 'kits/receipts/2')!;

it('keeps the first missed order separate from the last quarantined job', () => {
	const run = new Playback(outage, [1, 2, 1, 1, 2]);
	const { marks, checks, duration } = run.receipt;
	expect(checks.map((c) => c.value)).toEqual([5, 0, 0, 1, 1]);
	expect(run.resultBox).toBe(run.problem);
	const missed = marks[run.problem];
	expect(missed).toMatchObject({ key: 3, at: 5000, op: 'drop', order: { actual: [], wanted: [piece(5, 3)] } });
	run.seek(duration);
	expect(run.box).toMatchObject({ key: 7, at: 8000 });
	run.seek(missed.at, run.problem);
	expect(run.box).toBe(missed);
	expect(run.stations[4].exposedRow(3)).toBe(-1);
});

it.each([
	{ pins: [1, 2, 1, 1, 3], attempt: 2, at: 7000 },
	{ pins: [1, 2, 1, 2, 1], attempt: 3, at: 6000 },
	{ pins: [1, 2, 1, 2, 2], attempt: 3, at: 8000 },
	{ pins: [1, 2, 1, 3, 0], attempt: 4, at: 6000 },
])('reviews the credit recovered on try $attempt at $at ms and rewinds its ledger', ({ pins, attempt, at }) => {
	const run = new Playback(outage, pins);
	const { marks, checks, review, duration } = run.receipt;
	expect(checks.map((c) => c.value)).toEqual([6, 0, 0, 1, 0]);
	const saved = marks[run.resultBox];
	expect(saved).toBe(marks.findLast((m) => m.op === 'write' && m.slip?.complete));
	expect(saved).toMatchObject({ key: 3, at, text: '#3 · Saved 10 points', stage: 'Ledger' });
	expect(saved.request?.order.actual).toEqual([piece(5, 3)]);
	expect(saved.order?.actual).toEqual(saved.request?.order.actual);
	expect(marks.filter((m) => m.deliveryId === 3 && m.op === 'work')).toHaveLength(attempt);
	expect(review?.note).toContain('try ' + attempt);
	expect(review?.onlyHere).toBe(true);
	run.seek(duration);
	expect(run.box?.key).toBe(7);
	for (const now of [at, at - 1, at]) {
		run.seek(now, now === at ? run.resultBox : -1);
		expect(run.stations[4].exposedRow(3) >= 0).toBe(now === at);
		if (now === at) expect(run.box).toBe(saved);
		else expect(run.box?.key).not.toBe(3);
	}
});

it('follows the job that actually hit the outage, even if another order retries later', () => {
	const card = juniorLine.cards.find((c) => c.id === 'receipts' && c.goal === 2)!;
	if (card.load.mode !== 'jobs') throw Error();
	const work = card.load.work.map((job) => ({
		...job,
		at: job.key === 2 ? 4000 : job.at,
		credit: { ...job.credit!, offlineUntil: job.key === 4 ? 6000 : 100 },
	}));
	const result = juniorLine.run({ ...card, load: { ...card.load, work } }, [1, 2, 1, 1, 3], 7143);
	expect(result.review?.box).toMatchObject({ key: 4, op: 'write' });
	expect(result.marks.find((m) => m.key === 2 && m.op === 'read')!.at).toBeGreaterThan(result.review!.box.at);
});
