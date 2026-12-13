import { describe, expect, it } from 'vitest';
import { uploadIntake, uploadTick } from '../depth-transfer-upload';

const readings = (model: ReturnType<typeof uploadIntake>) => JSON.stringify([model.metrics(), model.evidence?.(), model.visuals?.()]);

describe('uploadIntake', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const batch of ['small', 'large']) for (const mode of ['Inline', 'Before handoff', 'Buffered'])
			for (const transport of ['Whole body', 'Stream chunks']) for (const connectedWorkers of ['1', '2']) {
				const dials = { batch, mode, transport, cleanup: 'Discard staged chunks', connectedWorkers };
				const stepped = uploadIntake(dials);
				for (let ms = 0; ms < 7000; ms += uploadTick) stepped.step(ms);
				const once = uploadIntake(dials);
				once.step(7000 - uploadTick);
				expect(readings(once), JSON.stringify(dials)).toBe(readings(stepped));
			}
	});

	it('hands complete files to the workers in the order their last byte arrived', () => {
		const model = uploadIntake({ batch: 'large', mode: 'Buffered', transport: 'Stream chunks', cleanup: 'Discard staged chunks', connectedWorkers: '1' });
		model.step(7000 - uploadTick);
		const ready = Object.fromEntries(model.evidence!()[0].rows.map(row => [row[0], row[5]]));
		// Opening.mov (12 MiB) is complete at 1.25 s and Keynote.mov (16 MiB) at 1.75 s; one worker takes 1.25 s per file.
		expect(ready['Opening.mov']).toBe('2.5 s');
		expect(ready['Keynote.mov']).toBe('3.75 s');
		expect(ready['Trailer.mov']).toBe('5 s');
	});

	it('practises on a fresh copy of the service', () => {
		const model = uploadIntake({ batch: 'small', mode: 'Buffered', connectedWorkers: '2' });
		model.step(1000);
		const before = readings(model);
		// The 4 MiB file is complete at 250 ms, a free worker takes it in that round, and the client's poll follows.
		expect(model.practice?.('Artist', 1)).toEqual(['Practice 1 · first poll working · ready at 1250 ms']);
		expect(readings(model)).toBe(before);
	});
});
