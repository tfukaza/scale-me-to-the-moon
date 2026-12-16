import { expect, it } from 'vitest';
import { extras, kitShifts } from '../catalog';
import { FlightTrace } from '../flight-trace';
import { Playback } from '../playback';

const lab = (goal: number) => extras.get(kitShifts.find((s) => s.key === 'kits/night/' + goal)!)!;
const mixed = [1, 0, 2, 2, 1, 0, 1, 0, 0, 0, 0, 0];

it('keeps the valid return stroke and identifies the rejected half of the same channel', () => {
	// Chain two Assemblers on A or two Filters on B. The independently
	// addressed front CPU still replies while the upstream CPU is refused.
	for (const [pins, left] of [
		[mixed, false],
		[[1, 0, 2, 0, 1, 1, 0, 0, 1, 0, 0, 0], true],
	] as const) {
		const play = new Playback(lab(1), pins);
		const host = (at: number) => play.moduleTrace!.at(at).hosts[1];
		const replies = play.receipt.marks.filter((m) => m.pad === 0 && m.at === 48);
		expect(replies.map((m) => m.stage === 'Blocked').filter(Boolean)).toHaveLength(1);
		expect(replies.filter((m) => m.op === 'reply')).toHaveLength(2);
		for (const t of [43.99, 44, 46, 48, 60, 46]) {
			const reading = host(t);
			const latched = t >= 44 && t <= 48;
			expect(!!reading.blueprintRefused).toBe(latched && left);
			expect(!!reading.packageRefused).toBe(latched && !left);
			expect(reading.relay?.blocked).toBe(t >= 44 && t < 48 ? false : undefined);
		}
	}
});

it('keeps incomplete contents distinct from an upstream refusal', () => {
	const board = lab(3);
	const play = new Playback(board, board.card.start);
	expect(play.receipt.marks.some((m) => m.pad === 0 && m.at === 48 && !m.slip?.complete)).toBe(true);
	const router = play.moduleTrace!.at(46).hosts[1];
	expect(router.relay?.blocked).toBe(false);
	expect(router.blueprintRefused || router.packageRefused).toBeFalsy();
});

it('keeps both return signals in one pulse, regardless of journal order and after a rewind', () => {
	const play = new Playback(lab(1), mixed);
	for (const reverse of [false, true]) {
		const marks = play.receipt.marks.slice();
		const trace = new FlightTrace(reverse ? marks.reverse() : marks, play.pace);
		for (const [from, pad, at] of [[2, 1, 42], [1, 0, 46], [1, 0, 78], [1, 0, 46]]) {
			const same = (m: { from?: number; pad: number; at: number }) =>
				m.from === from && m.pad === pad && m.at === at + 2;
			trace.seek(at);
			expect(trace.legs.filter((f) => same(f.mark)).length).toBeGreaterThan(1);
			expect(trace.visible.filter((f) => same(f.mark))).toMatchObject([
				{ start: at - 2, end: at + 2, mixed: true },
			]);
		}
		trace.seek(326);
		expect(trace.visible.some((f) => f.mixed)).toBe(false);
	}
});
