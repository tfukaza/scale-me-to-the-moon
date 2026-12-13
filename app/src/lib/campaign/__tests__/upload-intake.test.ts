import { describe, expect, it } from 'vitest';
import { uploadIntake, uploadTick } from '../depth-transfer-upload';

const readings = (model: ReturnType<typeof uploadIntake>) => JSON.stringify([model.metrics(), model.evidence?.(), model.visuals?.()]);

describe('uploadIntake', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const batch of ['small', 'large']) for (const mode of ['Inline', 'Before handoff', 'Buffered'])
			for (const transport of ['Whole body', 'Stream chunks']) for (const connectedWorkers of ['1', '2']) {
				const dials = { batch, mode, transport, cleanup: 'Discard staged chunks', connectedWorkers };
				const stepped = uploadIntake(dials);
				for (let ms = uploadTick; ms <= 7000; ms += uploadTick) stepped.advanceTo(ms);
				const once = uploadIntake(dials);
				once.advanceTo(7000);
				expect(readings(once), JSON.stringify(dials)).toBe(readings(stepped));
			}
	});

	it('hands complete files to the workers in the order their last byte arrived', () => {
		const model = uploadIntake({ batch: 'large', mode: 'Buffered', transport: 'Stream chunks', cleanup: 'Discard staged chunks', connectedWorkers: '1' });
		model.advanceTo(7000);
		const ready = Object.fromEntries(model.evidence!()[0].rows.map(row => [row[0], row[5]]));
		// Opening.mov (12 MiB) is complete at 1.25 s and Keynote.mov (16 MiB) at 1.75 s; one worker takes 1.25 s per file.
		expect(ready['Opening.mov']).toBe('2.5 s');
		expect(ready['Keynote.mov']).toBe('3.75 s');
		expect(ready['Trailer.mov']).toBe('5 s');
	});
});
