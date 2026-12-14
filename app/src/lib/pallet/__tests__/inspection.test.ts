import { it, expect } from 'vitest';
import { describeTray, handoffAt } from '../inspection';
import { levels } from '../levels';
import { Yard, type Layout } from '../yard';

it('can revisit the reply before a replica catches up without changing the received edition', () => {
	for (const side of [0, 1] as const) {
		const level = levels[2];
		const layout: Layout = {
			...level.start,
			pads: ['primary', 'replica'],
			track: 'copy',
			paths: { write: 0, editor: side, read: 1 },
		};
		const run = new Yard(level, layout);
		run.engine.advanceTo(level.duration);
		const editor = run.trays[3];
		const review = new Yard(level, layout);
		review.engine.advanceTo(handoffAt(editor));
		expect(review.engine.now).toBe(343);
		const t = review.trays[3];
		expect(describeTray(review, t)).toBe(
			side ? 'B · Read replica · Returning original' : 'A · PostgreSQL · Returning sealed',
		);
		expect(review.shelves[1][0].version).toBe(1);
		review.engine.advanceTo(367);
		expect(review.shelves[1][0].version).toBe(2);
		expect(t.actual).toBe(side ? 1 : 2);
		review.engine.advanceTo(level.duration);
		expect(review.result).toEqual(run.result);
		expect(t).toEqual(editor);
		expect(t.end - t.order.at).toBe(184);
		expect(review.won).toBe(!side);
	}
});
it('uses the actual receiving socket for a queued job and replays the spill on the same side', () => {
	const level = levels[1];
	for (const side of [0, 1] as const) {
		const layout: Layout = {
			...level.start,
			pads: ['primary', 'primary'],
			paths: { save0: side, save1: side, diamond: side, orange: side },
		};
		const run = new Yard(level, layout);
		run.engine.advanceTo(419);
		const station = side ? 'B' : 'A';
		expect(describeTray(run, run.trays[6])).toBe('Queued at ' + station + ' · PostgreSQL');
		run.engine.advanceTo(level.duration);
		const review = new Yard(level, layout);
		review.engine.advanceTo(handoffAt(run.trays[7]));
		expect(review.engine.now).toBe(427);
		expect(describeTray(review, review.trays[7])).toContain(station + ' at 420 ms');
		review.engine.advanceTo(level.duration);
		expect(review.result).toEqual(run.result);
	}
});
