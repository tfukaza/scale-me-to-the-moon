import { expect, it } from 'vitest';
import { juniorKits } from '../catalog';
import { Playback } from '../playback';

function run(goal: number, pins: number[]) {
	const shift = juniorKits.find((s) => s.key === 'kits/request-path/' + goal)!;
	return new Playback(shift, pins);
}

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
