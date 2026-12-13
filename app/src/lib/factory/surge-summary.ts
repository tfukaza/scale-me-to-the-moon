import { measureFactory, measureFaultCases, type Factory, type qualifyFactory } from './engine';
import { goalReading, type BenchmarkFrame, type ScoreSummary } from './scorecard';
import { type ForecastFault, surgeAuthorTarget, surgeLength, surgeReadTarget } from './surges';
import { diskPressureSlowdown } from './incidents';
import { hourly, type Board, type Offer } from './topology';

type SurgeResult = NonNullable<Factory['surges']['last']>;

function incidentGoal(offer: Offer, actual: number | null) {
	return goalReading('incident', offer.requireFreshReads ? 'Fresh reads on time during incident' : 'On-time reads during incident',
		actual, surgeReadTarget, '%');
}

function resultIncident(result: SurgeResult, offer: Offer) {
	const m = result.metrics;
	return incidentGoal(offer, result.incident?.target && m?.incidentReads ? 100 * m.incidentMet / m.incidentReads : null);
}

function trafficGoals(offer: Offer, score: number | null, authors: number | null, cost: number) {
	return [
		goalReading('public', offer.requireFreshReads ? 'Fresh reads within 200 ms' : 'Reads within 200 ms', score, surgeReadTarget, '%'),
		goalReading('author', offer.audience === 'shop' ? 'Fresh merchant rereads' : 'Fresh author rereads', authors, surgeAuthorTarget, 'count'),
		goalReading('lease', 'Peak lease', cost, offer.budget, '$/hr', true),
	];
}

function liveSurgeGoals(factory: Factory, cost: number) {
	const { offer, surges } = factory;
	if (surges.last) return surgeSummary(surges.last, offer, cost, null).goals;
	const c = surges.counts;
	const goals = trafficGoals(offer, surges.score(offer), c.fresh, Math.max(cost, c.maxCost));
	const incident = surges.incident;
	if (incident?.target && factory.time >= incident.start) {
		goals.push(incidentGoal(offer, c.incidentReads ?
			100 * (offer.requireFreshReads ? c.incidentFreshOnTime : c.incidentOnTime) / c.incidentReads : null));
	}
	return goals;
}

export function surgeSummary(
	result: SurgeResult,
	offer: Offer,
	cost: number,
	coverage: ReturnType<typeof qualifyFactory>,
): ScoreSummary {
	const metrics = result.metrics;
	const goals = trafficGoals(offer, metrics?.reads ? result.score : null, metrics?.authors ?? null, metrics?.maxCost ?? cost);
	if (result.incident) goals.push(resultIncident(result, offer));
	if (!coverage) return { goals };

	const worst = coverage.worst?.result;
	const incident = worst?.incident;
	return {
		goals,
		qualification: {
			passed: coverage.passed, tested: coverage.tested,
			weakest: worst && incident ? {
				machine: incident.label, onset: incident.start, incident: resultIncident(worst, offer), missed: worst.missed,
				capacityWindow: {
					start: incident.start - (worst.end - surgeLength), end: incident.end - (worst.end - surgeLength),
					duration: surgeLength, capacity: incident.kind === 'disk-pressure' ? 100 / diskPressureSlowdown : 0,
				},
			} : undefined,
		},
	};
}

export function* benchmarkFactory(design: Board, offer: Offer, seed: number, fault?: ForecastFault) {
	const cost = hourly(design);
	const trial = measureFactory(design, offer, seed, fault);
	let step = trial.next();
	while (!step.done) {
		const factory = step.value;
		const elapsed = factory.surges.last ? surgeLength : Math.max(0, factory.time - (factory.surges.start ?? factory.time));
		const goals = liveSurgeGoals(factory, cost);
		const frame: BenchmarkFrame = { stage: elapsed ? 'Peak traffic' : 'Traffic warming up', elapsed, clockAt: factory.time, total: surgeLength, holdMs: 9000 / (surgeLength + 5), goals,
			events: factory.measureEvents };
		yield { factory, frame };
		step = trial.next();
	}
	const cases = measureFaultCases(design, offer, seed);
	let next = cases.next();
	while (!next.done) {
		const { run, passed, tested, completed } = next.value;
		const frame: BenchmarkFrame = { stage: run.result.incident?.label ?? 'Incident tests', elapsed: completed, total: tested, unit: 'cases',
			caseLog: { name: (run.result.incident?.label ?? 'Fault') + ' · ' + run.result.incident?.start + ' s', events: run.journal, passed: run.result.passed },
			goals: [...surgeSummary(run.result, offer, run.cost, null).goals, goalReading('cases', 'Incident cases passed', passed, tested, 'count')] };
		yield { factory: null, frame };
		next = cases.next();
	}
	return { forecast: step.value, qualification: next.value };
}
