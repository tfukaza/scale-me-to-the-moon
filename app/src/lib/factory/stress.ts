import { AvailabilityMonitor, MonitorTransitions, type RunEvent } from '../measure/run';
import { clickBudget, clickProfiles, Clickstream, lease, type ClickProfile, type Pipeline } from './clickstream';

import { linkVisitor, advertiser } from './reporting';
import { goalReading, type BenchmarkFrame } from './scorecard';

export interface ForecastResult {
	profile: ClickProfile;
	seed: number;
	start: number;
	end: number;
	redirects: number;
	lateRedirects: number;
	missingRedirects: number;
	counted: number;
	offered: number;
	peakBacklog: number;
	settlementWait: readonly number[];
	passed: boolean;
}
export function pipelineGoals(config: Pipeline, rows: readonly ForecastResult[], current?: Clickstream) {
	const samples = rows.map(row => ({ fast: 100 * row.redirects / row.offered, report: 100 * row.counted / row.offered }));
	if (current?.arrived) samples.push(current.result());
	return [
		goalReading('redirect', 'Lowest on-time redirect rate', samples.length ? Math.min(...samples.map(s => s.fast)) : null, linkVisitor.minimumPercent, '%'),
		goalReading('counted', 'Lowest click counting rate', samples.length ? Math.min(...samples.map(s => s.report)) : null, advertiser.minimumPercent, '%'),
		goalReading('lease', 'Hourly lease', lease(config), clickBudget, '$/hr', true),
		goalReading('profiles', 'Outage profiles passed', rows.filter(row => row.passed).length, clickProfiles.length, 'count'),
	];
}

export function* measurePipeline(config: Pipeline, first: number, watch?: (sim: Clickstream) => void): Generator<BenchmarkFrame, ForecastResult[]> {
	const rows: ForecastResult[] = [];
	for (const [i, profile] of clickProfiles.entries()) {
		const seed = (first + 65537 * i) % 1000000;
		const sim = new Clickstream({ ...config }, seed, 0, profile);
		const history: RunEvent[] = [];
		const monitor = new MonitorTransitions();
		const availability = new AvailabilityMonitor();
		let previousArrivals = 0, previousReplies = 0, previousRate = -1;
		while (!sim.done) {
			const events = monitor.read(sim.dashboard);
			const detected = availability.sample(sim.time, sim.arrived - previousArrivals, sim.acknowledged - previousReplies);
			if (detected) events.push(detected);
			previousArrivals = sim.arrived; previousReplies = sim.acknowledged;
			const rate = sim.demandAt(sim.time);
			if (rate !== previousRate) events.push({ at:sim.time, kind:'traffic', label:rate + ' link visitors/s' });
			previousRate = rate;
			if (sim.time === sim.incident.start || sim.time === sim.incident.end) {
				const down = sim.time === sim.incident.start;
				events.push({ at: sim.time, kind: down ? 'device' : 'recovery', label: down ? 'Reporting store offline' : 'Reporting store restored', critical: down });
			}
			history.push(...events);
			if (i === 0) watch?.(sim);
			if (i === 0) yield { stage: profile.name, elapsed: sim.time, total: 60, goals: pipelineGoals(config, rows, sim), events };
			sim.tick();
		}
		const result = sim.result();
		rows.push({
			profile, seed, start: sim.incident.start, end: sim.incident.end,
			redirects: sim.onTime, lateRedirects: sim.lateRedirects, missingRedirects: sim.missing,
			counted: sim.countedByClose, offered: sim.arrived, peakBacklog: sim.peakBacklog,
			settlementWait: sim.settlementWait, passed: result.passed,
		});
		const close: RunEvent = { at: 60, kind: 'result', label: result.passed ? 'Profile passed' : 'Goals missed',
			detail: sim.onTime + ' on-time redirects · ' + sim.countedByClose + ' clicks counted of ' + sim.arrived };
		const finalEvents = [...monitor.read(sim.dashboard), close];
		history.push(...finalEvents);
		yield { stage: profile.name, elapsed: i === 0 ? 60 : i + 1, total: i === 0 ? 60 : clickProfiles.length,
			unit: i === 0 ? undefined : 'cases', events: finalEvents, goals: pipelineGoals(config, rows),
			caseLog: i === 0 ? undefined : { name: profile.name, events: history, passed: result.passed } };
	}
	return rows;
}

export function testPipeline(config: Pipeline, first: number): ForecastResult[] {
	const trial = measurePipeline(config, first);
	let step = trial.next();
	while (!step.done) step = trial.next();
	return step.value;
}
