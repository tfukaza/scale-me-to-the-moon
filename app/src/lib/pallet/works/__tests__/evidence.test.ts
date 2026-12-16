import { expect, it } from 'vitest';
import { inspectPage, piece, requestSlip, type Piece } from '../../../game/resources/order';
import { campaign } from '../course';
import { evidence, goalText, measure, outcome, Playback } from '../playback';
import type { Mark } from '../types';

it.each([
	['celebrity/1', 'Crew 1 · Missing #3 · 98.5 ms late'],
	['celebrity/2', 'Crew 3 · DB wait 180.5 ms · 88.5 ms late'],
	['reading-list/2', 'Crew 4 · 58 ms late'],
])('keeps the measured problem for %s when stepping back to its delivery', (key, expected) => {
	const board = campaign.find((b) => b.key === 'kits/' + key)!;
	const play = new Playback(board, board.card.start);
	const mark = play.receipt.marks[play.problem];
	const full = mark.text;
	expect(evidence(mark)).toBe(expected);
	play.seek(mark.at, play.problem);
	expect(evidence(play.chosen!)).toBe(expected);
	expect(mark.text).toBe(full);
});

const a = piece(5, 8);
const b = piece(5, 7);
function delivery(actual: Piece[], elapsed = 75): Mark {
	return {
		at: elapsed,
		pad: 0,
		key: 20,
		op: 'reply',
		text: 'Detailed inspection',
		request: { ...requestSlip(0, 'Read', 'Receipt', 'An arbitrary query'), recipient: 'East dock' },
		contents: 'receipts',
		...inspectPage([a, b], actual, elapsed, 75),
	};
}

it('identifies the absent key on a shifted page and uses the measured deadline', () => {
	expect(evidence(delivery([b]))).toBe('East dock · Missing #8');
	expect(evidence(delivery([a, b], 76.5))).toBe('East dock · 1.5 ms late');
});

it('keeps units with the measurement in the ticket, comparison and targets', () => {
	const rate = { name: 'Current', value: 2.0833, target: 95, unit: '%' };
	expect(outcome(rate)).toBe('Current · 2.08% < 95%');
	expect(measure({ ...rate, value: 100 })).toBe('100%');
	expect(goalText(rate)).toBe('Current ≥ 95%');
	expect(outcome({ name: 'Time', value: 20, target: 80, unit: 'ms', max: true })).toBe(
		'Time · 20 ms ≤ 80 ms',
	);
	expect(measure({ ...rate, unit: '$', value: 40 })).toBe('$40');
});

it('keeps the precise log for reordered, stale, excess, on-time or less structured events', () => {
	const late = delivery([a, b], 100);
	for (const mark of [
		delivery([b, a]),
		delivery([piece(5, 8, 2), b]),
		delivery([a, b, b]),
		delivery([a, b]),
		{ ...late, request: undefined },
		{ ...late, slip: { ...late.slip!, lateByMs: undefined } },
		{ ...late, op: 'drop' as const },
	]) {
		expect(evidence(mark)).toBe(mark.text);
	}
});
