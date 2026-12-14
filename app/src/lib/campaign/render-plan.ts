import { classArrivals } from '../factory/workload';
import { classRun } from './class-run';
import type { Installation } from './equipment';
import { renderMetrics as m, type RenderAct } from './render-acts';
import type { SimulationPlan } from './simulation-profile';
import { webInterval, webPace, webSpeeds } from './simulation-profile';

/** How many jobs of class `id` the act sends in its first `seconds` (the whole run by default). */
export function jobsSent(act: RenderAct, id: string, seconds = act.seconds) {
	const c = act.classes.find(c => c.id === id);
	if (!c) return 0;
	let sent = 0;
	for (let sec = 0; sec < Math.min(seconds, act.seconds); sec++) sent += classArrivals(c, sec);
	return sent;
}

/** Seconds to one decimal place. */
const seconds = (ms: number) => Math.round(ms / 100) / 10;

/**
 * Runs one goal of the render farm on the installed floor. Finals and previews are real jobs on the shared factory
 * engine: they queue in RabbitMQ and hold a render node's slot until done, so a preview waits behind whatever the
 * node it reaches is rendering.
 */
export function renderPlan(act: RenderAct, board: Installation, seed: number): SimulationPlan {
	const { sim, stats, rent, floor } = classRun({ id: act.id, title: act.title, objective: act.objective, client: 'Paper Kite Studio',
		keys: act.shots, budget: act.budget, classes: act.classes }, board, seed);
	const finalsDue = jobsSent(act, 'final'), previewsDue = jobsSent(act, 'preview');
	const metrics = (): Record<string, number> => {
		const previewsDone = stats.completed('preview');
		// Out of the previews sent so far: one that failed or is still waiting was not on time. By the end of the
		// run that is every preview the run sends.
		const sent = Math.max(previewsDone, jobsSent(act, 'preview', Math.floor(sim.now / 1000)));
		return {
			[m.previewsOnTime]: sent ? Math.round(1000 * stats.onTime('preview') / sent) / 10 : NaN,
			[m.previewP95]: previewsDone - stats.failed('preview') > 0 ? seconds(stats.percentile('preview', 95)) : NaN,
			[m.finalsByDailies]: stats.storedByDue('final'),
			[m.finalsLate]: finalsDue - stats.storedByDue('final'),
			[m.lastFinal]: stats.stored('final') ? seconds(stats.lastStored('final')) : NaN,
			[m.previewsSent]: previewsDue,
			[m.lease]: rent,
		};
	};
	return {
		model: {
			planned: act.classes.flatMap(c => (c.rushes ?? []).map(rush => ({ at: rush.from, label: c.label + ' burst' }))),
			advanceTo(ms) { sim.advanceTo(ms); },
			metrics,
			evidence() {
				const worst = stats.worst('preview');
				const step = worst?.steps.find(s => s.operation?.startsWith('Render'));
				return [{
					title: 'Render farm',
					columns: ['Observation', 'Result'],
					rows: [
						['Previews on time', stats.onTime('preview') + '/' + previewsDue],
						['Slowest preview', worst ? worst.failure ?? seconds(worst.ms) + ' s' : '—'],
						['It waited for a node', step ? seconds(step.wait) + ' s, then rendered on ' + step.name : '—'],
						['Finals ready for dailies', stats.storedByDue('final') + '/' + finalsDue],
						['Last final ready', stats.stored('final') ? seconds(stats.lastStored('final')) + ' s' : '—'],
						['Farm lease', '$' + rent + '/hr'],
					],
				}];
			},
			floor,
		},
		interval: webInterval, pace: webPace, speeds: webSpeeds, duration: act.seconds * 1000,
	};
}
