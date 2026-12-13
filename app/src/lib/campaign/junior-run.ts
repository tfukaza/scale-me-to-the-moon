import { webBoard } from './installed-systems';
import { lease, type Installation } from './equipment';
import type { Design, Drill } from '../redundancy/scenarios';
import { finishAt, qualificationFaults, RedundancyTrial, type DrillResult } from '../redundancy/trial';
import { missingPath, webInterval, webPace, webSpeeds, type SimulationPlan } from './simulation-profile';

export function liveOutagePlan(drill: Drill, board: Installation, seed: number): SimulationPlan {
	const design: Design = { board: webBoard(board), sites: {}, probe: 0, misses: 1, successes: 1, promote: false, synchronous: false };
	const trials = qualificationFaults(design, drill).map(fault => new RedundancyTrial(design, drill, fault, seed));
	const visible = trials[0];
	const rent = lease(board);
	let eventIndex = 0;
	let results: DrillResult[] = [];
	let qualified = 0;
	if (!visible)
		return { component: missingPath('Wire Public fiber through NGINX, Node.js, and PostgreSQL to test app outages.'), interval: 1000, duration: 1000 };
	return { interval: webInterval, pace: webPace, speeds: webSpeeds, duration: finishAt * 1000, component: {
		step(time) {
			for (const trial of trials) trial.advanceTo(time + webInterval);
			if (visible.done) {
				results = trials.map(trial => trial.snapshot()).sort((a, b) => a.rate - b.rate || a.allRate - b.allRate);
				qualified = results.filter(result => result.passed).length;
			}
		},
		apply() {},
		events() {
			const events = visible.journal.slice(eventIndex);
			eventIndex = visible.journal.length;
			return events;
		},
		floor: () => ({
			board, flow: visible.flow, replyFlow: visible.replyFlow, traffic: visible.traffic,
			queue: node => visible.queueFeedback(node)?.waiting ?? visible.queue(node),
			condition: id => visible.condition(id),
		}),
		metrics: () => ({
			'Installed lease ($/hr)': rent,
			'Worst-case timely reads (%)': results[0]?.rate ?? 0,
			'Worst-case reads offered': results[0]?.total ?? 0,
			'Qualified fault cases (%)': 100 * qualified / trials.length,
		}),
		evidence() {
			const failed = results.find(result => !result.passed);
			const sample = failed?.failure;
			const missedLease = drill.budget !== undefined && rent > drill.budget;
			const issue = failed ? failed.label + ' offline. ' + (sample
				? 'Reader at ' + sample.second + ' s · ' + sample.detail
				: failed.firstIssue || 'Too few readers received a timely reply.')
				: missedLease ? 'All tested outages met the reading promise. The installation costs $' + rent + '/hr against a $' + drill.budget + '/hr lease.' : undefined;
			return [{ title: 'App outage qualification', columns: ['App offline', 'Timely outage reads', 'First missed read', 'Example reply path'],
				issue,
				rows: results.map(result => [result.label + ' · ' + result.target, result.timely + '/' + result.total,
					result.failure ? result.failure.second + ' s · ' + result.failure.detail : 'All outage reads on time',
					result.success?.reply.join(' → ') ?? 'No timely reply sample']) }];
		},
	} };
}

