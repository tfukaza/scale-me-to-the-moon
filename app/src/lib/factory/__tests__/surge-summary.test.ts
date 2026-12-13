import { describe, expect, it } from 'vitest';
import { forecastFactory, qualifyFactory } from '../engine';
import { benchmarkFactory, surgeSummary } from '../surge-summary';
import { Surges } from '../surges';
import { diskPressureSlowdown } from '../incidents';
import { offers, starter } from '../topology';

describe('Factory scorecard summary', () => {
	it('uses Archive Night’s fresh and on-time result and keeps the weakest case separate', () => {
		const offer = offers.find(item => item.id === 'archive')!;
		const board = starter('connected');
		const forecast = forecastFactory(board, offer, 7143);
		const coverage = qualifyFactory(board, offer, 7143)!;
		const actual = surgeSummary(forecast.result, offer, forecast.cost, coverage);
		const weakest = coverage.worst!;
		expect(actual.goals).toMatchObject([
			{ id: 'public', actual: forecast.result.score, target: 95, unit: '%' },
			{ id: 'author', actual: forecast.result.metrics!.authors, target: 2, unit: 'count' },
			{ id: 'lease', actual: forecast.result.metrics!.maxCost, target: offer.budget, unit: '$/hr' },
			{ id: 'incident', target: 95, unit: '%' },
		]);
		expect(actual.qualification).toMatchObject({
			passed: coverage.passed, tested: coverage.tested,
			weakest: {
				machine: weakest.result.incident!.label, onset: weakest.result.incident!.start,
				capacityWindow: {
					start: weakest.result.incident!.start - 5, end: weakest.result.incident!.end - 5,
					duration: 30, capacity: 100 / diskPressureSlowdown,
				},
			},
		});
	});

	it('introduces incident stats as the benchmark reaches each phase', () => {
		const offer = offers.find(item => item.id === 'archive')!;
		const trial = benchmarkFactory(starter('connected'), offer, 7143);
		const warmup = trial.next();
		if (warmup.done) throw new Error('Expected a warmup frame');
		expect(warmup.value.frame.goals.map(goal => goal.id)).toEqual(['public', 'author', 'lease']);

		let sawIncident = false;
		let sawCases = false;
		for (const { frame } of trial) {
			const ids = frame.goals.map(goal => goal.id);
			if (frame.unit === 'cases') {
				expect(ids).toContain('cases');
				sawCases = true;
			} else {
				expect(ids).not.toContain('cases');
				sawIncident ||= ids.includes('incident');
			}
		}
		expect(sawIncident && sawCases).toBe(true);
	});

	it('distinguishes unmeasured reads from measured zero', () => {
		const offer = offers[0];
		const surge = new Surges();
		surge.schedule(5, starter('connected'), offer, 7143);
		surge.finish(offer);
		expect(surgeSummary(surge.last!, offer, 32, null).goals[0].actual).toBeNull();
		surge.offered(5000);
		surge.finish(offer);
		expect(surgeSummary(surge.last!, offer, 32, null).goals[0].actual).toBe(0);
	});

	it('excludes a fast stale reply from the Archive Night goal', () => {
		const offer = offers.find(item => item.id === 'archive')!;
		const surge = new Surges();
		surge.schedule(5, starter('connected'), offer, 7143);
		surge.offered(5000);
		surge.delivered(5000, 27, true);
		surge.finish(offer);
		expect(surge.last!.deadlineScore).toBe(100);
		expect(surgeSummary(surge.last!, offer, 32, null).goals[0].actual).toBe(0);
	});
});
