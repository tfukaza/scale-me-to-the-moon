import { expect, it } from 'vitest';
import { RenderFarm } from '../video';
it('changes early playback while preserving unfinished HD work', () => {
	const fifo = new RenderFarm(),
		preview = new RenderFarm(2, 'Previews first');
	for (let i = 0; i < 24; i++) {
		fifo.step();
		preview.step();
	}
	expect(fifo.checkpoint).toEqual({ previews: 3, hd: 2 });
	expect(preview.checkpoint).toEqual({ previews: 8, hd: 0 });
	while (!preview.finished) preview.step();
	expect(preview.counts).toEqual({ previews: 8, hd: 8 });
});

it('attributes mixed schedules to the applied policies without overwriting the opening result', () => {
	const mixed = new RenderFarm(2, 'Previews first');
	while (mixed.time < 4.25) mixed.step();
	mixed.policy = 'HD first';
	while (mixed.time < 6) mixed.step();
	expect(mixed.checkpoint).toEqual({ previews: 8, hd: 0 });
	expect(mixed.openingPolicy).toBe('Mixed policies');
	expect(mixed.openingTimeline).toEqual([
		{ at: 0, policy: 'Previews first' },
		{ at: 4.25, policy: 'HD first' },
	]);
	mixed.policy = 'Arrival order';
	mixed.step();
	expect(mixed.openingTimeline).toHaveLength(2);

	const timed = new RenderFarm(2, 'Arrival order');
	timed.step();
	timed.policy = 'Previews first';
	while (timed.time < 6) timed.step();
	expect(timed.checkpoint).toEqual({ previews: 8, hd: 1 });
});
