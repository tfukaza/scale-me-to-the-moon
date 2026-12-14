import { expect, it } from 'vitest';
import { progressStarter, receipts, type ProgressDesign } from '../progress';
import { readout, resultText, review, runAt } from '../progress-review';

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
