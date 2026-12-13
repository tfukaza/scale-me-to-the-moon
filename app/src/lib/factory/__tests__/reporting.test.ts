import { describe, expect, it } from 'vitest';
import { ClickLedger } from '../reporting';
import { ReportChannel, newChannel } from '../report-channel';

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

	it('goes on with a second under way: the attempts its workers have left and what its route has delivered', () => {
		const inline = { mode: 'inline' as const, buffer: 0 };
		const whole = new ClickLedger(), wholeRoute = new ReportChannel(newChannel(), true, 'Reporting store', 'report', 'begin');
		const one = whole.begin(inline, 1, true, true, 1, false, { channels: [wholeRoute], route: wholeRoute });
		for (let i = 0; i < 12; i++) one.receive(i);
		one.finish();

		// The same second, stopped after five clicks and picked up by a new ledger pass over the kept channel.
		const split = new ClickLedger(), state = newChannel();
		const begun = new ReportChannel(state, true, 'Reporting store', 'report', 'begin');
		const first = split.begin(inline, 1, true, true, 1, false, { channels: [begun], route: begun });
		for (let i = 0; i < 5; i++) first.receive(i);
		expect(first.attempts()).toBe(3);
		const kept = new ReportChannel(state, true, 'Reporting store', 'report', 'resume');
		const rest = split.begin(inline, 1, true, true, 1, false, { channels: [kept], route: kept }, first.attempts());
		for (let i = 5; i < 12; i++) rest.receive(i);
		expect(rest.attempts()).toBe(0);
		rest.finish();

		expect(split).toEqual(whole);
		expect(split).toMatchObject({ arrived: 12, acknowledged: 8, counted: 8 });
	});
});
