import { describe, expect, it } from 'vitest';
import { ClickLedger } from '../reporting';

const buffered = { mode: 'buffered' as const, buffer: 4 };

describe('ClickLedger', () => {
	it('takes clicks one at a time through a second and delivers when the second ends', () => {
		const ledger = new ClickLedger();
		const second = ledger.begin(buffered, 1, true, true, 1, false);
		for (let i = 0; i < 6; i++) second.receive(i * 100);
		// Four fit the durable queue; nothing is counted before the workers' turn at the end of the second.
		expect(ledger).toMatchObject({ arrived: 6, acknowledged: 4, counted: 0 });
		expect(ledger.queue).toEqual([1, 2, 3, 4]);
		second.finish();
		expect(ledger).toMatchObject({ counted: 4, lastCounted: 4, lastOnTime: 4 });
		expect(ledger.queue).toEqual([]);
	});

	it('gives the same second whether clicks come one at a time or as a count', () => {
		const stepped = new ClickLedger(), whole = new ClickLedger();
		for (let round = 0; round < 5; round++) {
			const arrivals = 3 + round * 2, workers = round % 2;
			const second = stepped.begin(buffered, workers, true, true, 1, false);
			for (let i = 0; i < arrivals; i++) second.receive(i);
			second.finish();
			whole.process(buffered, arrivals, workers, true, true, 1, false);
		}
		expect(stepped).toEqual(whole);
		expect(stepped.counted).toBeGreaterThan(0);
	});

	it('turns an inline click away once the workers have no attempt left this second', () => {
		const ledger = new ClickLedger();
		const second = ledger.begin({ mode: 'inline', buffer: 0 }, 1, true, true, 1, true);
		for (let i = 0; i < 10; i++) second.receive(i);
		second.finish();
		expect(ledger).toMatchObject({ arrived: 10, acknowledged: 8, counted: 8, incidentMisses: 2 });
	});
});
