import { expect, it } from 'vitest';
import { extras, juniorKits } from '../catalog';
import { juniorPath } from '../junior-path';
import { Playback } from '../playback';

function run(goal: number, pins: number[]) {
	const shift = juniorKits.find((s) => s.key === 'kits/request-path/' + goal)!;
	return new Playback(shift, pins);
}

const grant = juniorKits.find((s) => s.key === 'kits/request-path/3')!;
const mixedShift = extras.get(grant)!;

it('returns the original and replacement parts through one serializer without clearing incoming work', () => {
	const play = new Playback(mixedShift, [1, 2, 0, 2]);
	const dock = play.dock!;
	const sender = dock.sender!;
	const state = (at: number) => {
		play.seek(at);
		return [
			sender.places.filter(Boolean).length,
			dock.pending.length,
			sender.landing?.current?.at,
			sender.printer?.current?.at,
		];
	};
	expect(state(0)).toEqual([0, 0, undefined, undefined]);
	expect(state(1)).toEqual([8, 0, undefined, undefined]);
	expect(sender.places.map((p) => Number(p?.loaded))).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
	expect(state(47.99)).toEqual([5, 3, undefined, undefined]);
	// The fourth place is released on the exact instant the second burst arrives.
	expect(state(48)).toEqual([8, 3, undefined, undefined]);
	expect(sender.spills).toHaveLength(0);
	expect(state(59)).toEqual([8, 3, 59, undefined]);
	expect(state(75)).toEqual([6, 3, 59, 71]);
	expect(sender.landing!.current!.order!.actual.map((p) => p.revision)).toEqual([1, 1]);
	expect(sender.landing!.next).toBe(83);
	expect(sender.printer!.next).toBe(95);
	expect(sender.printer!.current!.stage).toBe('Save receipt');
	expect(state(160)).toEqual([0, 3, 155, 143]);
	expect(sender.landing!.current!.order!.actual.map((p) => p.revision)).toEqual([2, 2]);
	expect(state(191)).toEqual([0, 0, 191, 143]);
	expect(state(75)).toEqual([6, 3, 59, 71]);
	expect(state(0)).toEqual([0, 0, undefined, undefined]);
	expect(run(3, [1, 2, 0, 2]).dock!.sender!.landing).toBeUndefined();
});

it('distinguishes an omitted load from the stale copy that comes back later', () => {
	const play = new Playback(mixedShift, [1, 1, 1, 1]);
	const sender = play.dock!.sender!;
	play.seek(1);
	expect(sender.spills).toHaveLength(4);
	expect(sender.landing!.current).toBeUndefined();
	expect(sender.printer!.current).toBeUndefined();
	play.seek(137);
	const copy = sender.landing!.current!;
	expect(copy).toMatchObject({ key: 2, version: 1, op: 'drop', from: 1, at: 137 });
	expect(copy.order!.wanted.map((p) => p.revision)).toEqual([2, 2]);
	expect(play.receipt.checks.map((m) => m.value)).toEqual([4, 0, 6, 17]);
});

it('keeps the grant, receiver and per-request deadline independent in mixed traffic', () => {
	const result = (pins: readonly number[]) => new Playback(mixedShift, pins).receipt.checks.map((c) => c.value);
	expect(result(mixedShift.card.start)).toEqual([0, 0, 11, 21]);
	expect(result([2, 2, 0, 2])).toEqual([0, 2, 10, 27]);
	expect(result([1, 2, 1, 2])).toEqual([0, 0, 12, 25]);
	const wins = [];
	for (let i = 0; i < 81; i++) {
		const pins = [0, 1, 2, 3].map((j) => Math.floor(i / 3 ** j) % 3);
		if (new Playback(mixedShift, pins).passed) wins.push(pins);
	}
	expect(wins).toEqual([[1, 2, 0, 2]]);
	const card = juniorPath.extra!.get(juniorPath.cards.find((c) => c.id === 'request-path' && c.goal === 3)!)!;
	const trial = structuredClone(card);
	trial.id = trial.title = trial.brief = trial.lesson = 'Documents';
	for (const pin of trial.sockets) pin.options = pin.options.map(() => '-');
	const original = juniorPath.run(card, wins[0], 7143);
	expect(juniorPath.run(trial, wins[0], 7143)).toEqual(original);
	expect(juniorPath.run({ ...trial, check: [] }, wins[0], 7143).marks).toEqual(original.marks);
});

it('separates mounted buffer places, discarded loads and outstanding receipts, including on rewind', () => {
	for (const [i, count] of [2, 4, 8].entries()) {
		const play = run(2, [2, 1, 2, i]);
		const rack = play.dock!.sender!;
		const visible = (at: number) => {
			play.seek(at);
			return [rack.places.filter(Boolean).length, rack.spills.length, play.dock!.pending.length];
		};
		expect(rack.places).toHaveLength(count);
		expect(visible(0)).toEqual([0, 0, 0]);
		expect(visible(3)).toEqual([count, 8 - count, 0]);
		expect(visible(6)).toEqual([count - 1, 8 - count, 1]);
		expect(play.dock!.pending[0].request).toBe(play.receipt.marks.find((m) => m.adapter)?.request);
		expect(visible(12)).toEqual([count - 2, 0, 2]);
		expect(visible(play.receipt.duration)).toEqual([0, 0, 0]);
		expect(visible(3)).toEqual([count, 8 - count, 0]);
		expect(play.flights.legs.filter((f) => f.mark.from === 0).map((f) => f.start)).toEqual(
			Array.from({ length: count }, (_, j) => (j + 1) * 6),
		);
		expect(play.passed).toBe(count === 8);
	}
});

it('points to the failed buffer even when another drop happened earlier', () => {
	const mixed = run(1, [0, 0, 0, 1]);
	const { checks, marks } = mixed.receipt;
	expect(marks[mixed.problem]).toMatchObject({ pad: 0, bufferFull: 'sender' });
	expect(marks[checks[1].focus!]).toMatchObject({ pad: 1, at: 52, bufferFull: 'intake' });
	expect(marks[mixed.problem].at).toBeGreaterThan(52);
	const faster = run(1, [1, 0, 0, 1]);
	expect(faster.receipt.marks[faster.problem].bufferFull).toBe('intake');
	const larger = run(1, [0, 2, 2, 1]);
	expect(larger.receipt.checks[0].value).toBe(checks[0].value);
	expect(run(1, [1, 1, 1, 0]).passed).toBe(true);
});
