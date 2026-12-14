import { describe, expect, it } from 'vitest';
import { seasons } from '../../campaign/seasons';
import { calendarPace, day, initialPolicy, portfolio, DailyLedger, type Policy } from '../resources/portfolio';
const samples: Record<string, Partial<Policy>[]> = {
	'room-to-grow': [{ extra: 4, lead: 7, replicas: 12, dynamic: 0 }],
	'second-rush': [{ extra: 5, lead: 8, idle: 25 }],
	'buy-or-rent': [{ idle: 0 }, { covered: 4, term: 90 }],
	'hosting-bill': [{ covered: 3, term: 90, idle: 0 }],
	'live-sports': [{ extra: 12, lead: 8, minimum: 4, covered: 4 }],
	'render-platform': [{ covered: 6, term: 90 }],
	'capacity-plan': [
		{ minimum: 4, extra: 12, lead: 7 },
		{ minimum: 0, buy: 6, covered: 2, term: 180 },
		{ minimum: 0, buy: 6, covered: 2, term: 180 },
	],
	'cloud-migration': [{ minimum: 0, buy: 7 }],
};
describe('calendar goals', () => {
	for (const chapter of seasons)
		chapter.plans.forEach((s, i) => {
			it(chapter.workloads[i], () => {
				const start = { ...initialPolicy, start: s.peak, duration: s.length };
				const before = portfolio(s, start);
				before.run.finish();
				const p = { ...start, ...samples[chapter.id][i] };
				const trial = portfolio(s, p);
				trial.run.finish();
				expect(before.passed()).toBe(false);
				expect(trial.passed()).toBe(true);
				const again = portfolio(s, p);
				while (!again.run.done) again.run.step();
				expect(again.metrics()).toEqual(trial.metrics());
				expect(again.fleets[0].history).toEqual(trial.fleets[0].history);
				expect(again.run.duration / calendarPace).toBe(s.days * 250);
			});
		});
	it('charges the full commitment if signed on the last day', () => {
		const ledger = new DailyLedger({ ...initialPolicy, covered: 2, begin: 180, term: 90 });
		for (let h = 0; h < 180 * 24; h++) ledger.charge(h, 0, 0, 0);
		expect(ledger.spent + ledger.remaining / 24).toBe(900);
		expect(ledger.unused / 24).toBe(10);
	});
	it('starts a new contract on the exact boundary only with renewal', () => {
		for (const renew of [0, 1]) {
			const b = new DailyLedger({ ...initialPolicy, covered: 1, renew });
			for (let h = 0; h < (31 * day) / 3600000; h++) b.charge(h, 0, 2, 0);
			expect(b.spent).toBe(30 * 14 + (renew ? 14 : 16));
		}
	});
});

describe('operating policies', () => {
	const s: import('../resources/portfolio').Season = {
		days: 30,
		budget: 5000,
		service: 95,
		peak: 1,
		length: 30,
		forecasts: [
			{
				name: 'Normal',
				waves: [
					[1, 2],
					[3, 6],
					[5, 2],
				],
			},
		],
	};
	function result(change: Partial<Policy>) {
		const trial = portfolio(s, { ...initialPolicy, ...change });
		trial.run.finish();
		return trial.fleets[0];
	}
	it('records a shortage that cleared before midnight', () => {
		const dynamic = result({}),
			warm = result({ minimum: 6, replicas: 12 });
		expect(dynamic.history[2]).toMatchObject({ ready: 6, pending: 8, starting: 4 });
		expect(dynamic.history[2].missed).toBeGreaterThan(0);
		expect(warm.report().service).toBe(100);
		expect(dynamic.report().cost).toBeLessThan(warm.report().cost);
	});
	it('bills draining through release and counts interrupted work', () => {
		const drain = result({ idle: 0 }),
			forced = result({ idle: 0, drain: 0 });
		expect(drain.report().cost - forced.report().cost).toBeCloseTo((4 * 8 * 2) / 24);
		expect(forced.report().interruptions).toBe(1);
		expect(drain.report().interruptions).toBe(0);
	});
	it('reclaims interruptible nodes and bills unused contracts', () => {
		const fleet = result({ interruptible: 1, covered: 2 });
		expect(fleet.history[10].incident).toBe('Cloud nodes reclaimed');
		expect(fleet.report().unused).toBe(360);
	});
	it('keeps practice interventions out of a new measurement', () => {
		const a = portfolio(s, { ...initialPolicy, idle: 0 });
		a.fleets[0].manual(-2);
		a.run.finish();
		expect(a.metrics().service).toBe(0);
		expect(result({}).report().service).toBeGreaterThan(95);
	});
	it('delivers hardware after the lead time and accounts for operations', () => {
		const r = result({ buy: 2, minimum: 0 });
		expect(r.history[13].owned).toBe(0);
		expect(r.history[14].owned).toBe(2);
		expect(r.report().operations).toBe(32);
	});
});
