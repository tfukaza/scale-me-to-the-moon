import { expect, it } from 'vitest';
import { apiWaitLimit, progressStarter, receipts, type ProgressDesign } from '../progress';
import { pollEvidence, readout, resultText, review, runAt } from '../progress-review';

const wired: ProgressDesign = { ticket: 'queued', linked: true, interval: 250 };

it('replays the committed state and the actual later reply as separate stops', () => {
	const atWrite = review(runAt(wired, 0), 0, 'printed');
	expect(atWrite).toEqual({ at: 1637, missing: false });
	const waiting = runAt(wired, atWrite.at);
	expect(readout(waiting.snapshot(), 0)).toBe('◆  Celery Done · PostgreSQL Done · Client Running at 1560 ms');
	expect(receipts(waiting.jobs[0])[0].seen).toBe(false);
	const atReply = review(waiting, 0, 'reply');
	expect(atReply).toEqual({ at: 1810, missing: false });
	const caughtUp = runAt(wired, atReply.at);
	expect(readout(caughtUp.snapshot(), 0)).toContain('Client Done at 1810 ms');
	expect(receipts(caughtUp.jobs[0])[0].seen).toBe(true);
	expect(review(caughtUp, 0, 'reply')).toEqual({ at: 1810, missing: true });
});

it('keeps failures and explanations local to the selected ticket', () => {
	const slow = runAt({ ...wired, interval: 1200 }, 4500);
	expect(resultText(slow, 0)).toContain('1080 ms later');
	expect(resultText(slow, 1)).toContain('376 ms after printing');
	const first = review(runAt(progressStarter, 0), 0, 'first');
	expect(first).toEqual({ at: 34, missing: false });
	const early = runAt(progressStarter, first.at);
	expect(readout(early.snapshot(), 0)).toContain('Client 404');
	expect(receipts(early.jobs[0])).toHaveLength(0);
	expect(review(early, 0, 'reply')).toEqual({ at: 34, missing: true });
});

it('separates refused and waiting jobs and explains an older success delivered after a 503', () => {
	const crowded = { ...wired, interval: 10 };
	const stop = review(runAt(crowded, 0), 0, 'refusal');
	expect(stop).toEqual({ at: 808, missing: false });
	const run = runAt(crowded, stop.at);
	const { serving, waiting, refused } = run.intake;
	expect(serving).toMatchObject({ key: 1, kind: 'read' });
	expect(waiting).toMatchObject([{ key: 2, kind: 'edit' }]);
	expect(refused).toMatchObject([{ key: 1, kind: 'read' }]);
	expect(new Set([serving?.id, waiting[0].id, refused[0].id]).size).toBe(3);
	expect(waiting[0].end - refused[0].arrive).toBeGreaterThan(apiWaitLimit);
	expect(run.snapshot()).toMatchObject({ polls: 48, rejected: 1, depth: 1 });
	expect(run.jobs[0].latest).toMatchObject({ state: '503', refusedBy: 'api' });
	expect(pollEvidence(run.snapshot(), 0)).toContain('sent at 800 ms');
	expect(pollEvidence(run.snapshot(), 1)).toBe('');
	const next = review(run, 0, 'reply');
	expect(next.at).toBe(810);
	const after = runAt(crowded, next.at);
	expect(after.jobs[0].latest?.state).toBe('Running');
	expect(after.jobs[0].latest?.at).toBeLessThan(after.jobs[0].pollLog.at(-2)!.at);
	expect(pollEvidence(after.snapshot(), 0)).toContain('770 ms, before the refused poll at 800 ms');
	const alternate = runAt(wired, stop.at);
	expect(alternate.intake.waiting).toHaveLength(0);
	expect(alternate.intake.refused).toHaveLength(0);
	expect(alternate.intake.serving).toMatchObject({ key: 2, kind: 'edit' });
	expect(alternate.snapshot()).toMatchObject({ polls: 3, rejected: 0 });
	expect(pollEvidence(alternate.snapshot(), 0)).toBe('');
});
it('never resets a falling slip on another refusal or invents a new request on small replay steps', () => {
	const crowded = { ...wired, interval: 10 };
	const stop = review(runAt(crowded, 0), 1, 'refusal');
	expect(stop.at).toBe(866);
	const replay = runAt(crowded, stop.at - 48);
	for (let t = stop.at - 47; t <= stop.at; t++) replay.advanceTo(t);
	expect(replay.intake).toEqual(runAt(crowded, stop.at).intake);
	expect(replay.intake.refused).toMatchObject([{ key: 2 }]);
	const first = replay.intake.refused[0].id;
	replay.advanceTo(888);
	expect(replay.intake.refused[0].id).toBe(first);
	expect(replay.intake.refused).toHaveLength(4);
	replay.advanceTo(900);
	expect(replay.intake.refused.some((s) => s.id === first)).toBe(false);
	replay.advanceTo(replay.duration);
	expect(replay.intake.refused).toHaveLength(0);
	expect(replay.intake.waiting).toHaveLength(0);
	expect(replay.snapshot()).toMatchObject({ passed: false, polls: 314, rejected: 83 });
});
