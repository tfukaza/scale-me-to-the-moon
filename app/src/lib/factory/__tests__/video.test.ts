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
