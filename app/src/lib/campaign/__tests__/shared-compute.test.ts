import { describe, expect, it } from 'vitest';
import { computeSampleMs, sharedCompute } from '../depth-capacity-compute';

const settings = { slots: '2', allocation: 'Lend idle slots', pool: '3', rush: 'At opening' };
const readings = (model: ReturnType<typeof sharedCompute>) => JSON.stringify([model.metrics(), model.evidence?.(), model.visuals?.()]);

describe('sharedCompute', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const slots of ['0', '1', '2', '3']) for (const allocation of ['Fixed reservation', 'Lend idle slots'])
			for (const rush of ['At opening', 'Overlaps rendering']) {
				const dials = { slots, allocation, pool: '4', rush };
				const stepped = sharedCompute(dials);
				for (let ms = 0; ms < 5000; ms += computeSampleMs) stepped.step(ms);
				const once = sharedCompute(dials);
				once.step(5000 - computeSampleMs);
				expect(readings(once), JSON.stringify(dials)).toBe(readings(stepped));
			}
	});

	it('keeps a reserved worker for previews unless the pool lends idle slots', () => {
		const fixed = sharedCompute({ ...settings, slots: '3', allocation: 'Fixed reservation' });
		const lending = sharedCompute({ ...settings, slots: '3' });
		for (const model of [fixed, lending]) model.step(4900);
		// With every worker reserved, readers are answered only on workers the pool lends.
		expect(fixed.metrics()['Regular web replies delivered']).toBe(0);
		expect(lending.metrics()['Regular web replies delivered']).toBeGreaterThan(0);
	});

	it('practises on a fresh pool and leaves the graded run alone', () => {
		const model = sharedCompute(settings), untouched = sharedCompute(settings);
		model.step(900);
		untouched.step(900);
		expect(model.practice?.('Film uploader', 5)).toEqual(['Regular · 4/5 previews ready', 'Premiere · 4/5 previews ready']);
		for (const run of [model, untouched]) run.step(4900);
		expect(readings(model)).toBe(readings(untouched));
	});
});
