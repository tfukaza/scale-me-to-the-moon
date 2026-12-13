import { Clickstream, clickBudget, clickProfiles } from '../factory/clickstream';
import { LinkExchange, exchangeWaves, preset, waveSeconds } from '../factory/link-exchange';
import { lease, type Installation } from './equipment';
import { InstalledGraph } from './workshop-design';
import type { Target } from './runtime';
import type { SimulationPlan } from './simulation-profile';
import { byInterval } from '../game/model-run';

export const clickstreamTargets: readonly Target[] = [
	{ metric: 'Demand profiles passed', threshold: clickProfiles.length },
	{ metric: 'Installed lease ($/hr)', threshold: clickBudget, maximum: true },
];
export const linkExchangeTargets: readonly Target[] = [
	{ metric: 'Launch waves passed', threshold: exchangeWaves.length },
];

export function clickstreamPlan(board: Installation, seed: number): SimulationPlan {
	const graph = new InstalledGraph(board);
	const app = graph.receiver('app');
	const broker = app && graph.downstream(app, 'queue'),
		source = broker ?? app;
	const workers = source
		? graph.outputsOf(source).filter((n) => n.tool === 'worker' && graph.downstream(n, 'report'))
		: [];
	const destinations = new Set(
		workers.flatMap((n) =>
			graph
				.outputsOf(n)
				.filter((target) => target.tool === 'report')
				.map((target) => target.id),
		),
	);
	const runs = workers.length
		? clickProfiles.map(
				(profile) =>
					new Clickstream(
						{
							mode: broker ? 'buffered' : 'inline',
							workers: workers.reduce((sum, n) => sum + n.level, 0),
							buffer: Number(broker?.settings.buffer ?? 160),
							mirror: destinations.size > 1,
						},
						seed,
						0,
						profile,
					),
			)
		: [];
	return {
		model: {
			// Every demand profile plays side by side, a second at a time.
			advanceTo: byInterval(1000, () => {
				for (const run of runs) if (!run.done) run.tick();
			}),
			metrics: () => ({
				'Demand profiles passed': runs.filter(
					(run) => run.done && run.result().fast >= 99 && run.result().report >= 99,
				).length,
				'Installed lease ($/hr)': lease(board),
			}),
			evidence: () => [
				{
					title: 'Traffic profiles',
					columns: ['Profile', 'Timely redirects (%)', 'Clicks counted (%)'],
					rows: runs.map((r, i) => [
						clickProfiles[i].name,
						r.result().fast.toFixed(1),
						r.result().report.toFixed(1),
					]),
				},
			],
		},
		interval: 1000, duration: 61000,
	};
}

export function linkExchangePlan(board: Installation): SimulationPlan {
	const graph = new InstalledGraph(board);
	const app = graph.receiver('app');
	const store = app && graph.outputsOf(app).find((n) => n.tool === 'dynamo' || n.tool === 'db');
	const layout = preset(store?.tool === 'db' ? 'Indexed SQL' : 'Key-value'),
		s = store?.settings;
	layout.group = s?.linkGroup === 'Creator' ? 'Creator' : 'Short code';
	layout.order = s?.linkOrder === 'Short code' ? 'Short code' : 'Creation time';
	layout.buckets = s?.buckets === '4' ? 4 : 1;
	layout.secondary = s?.secondary === 'Enabled';
	layout.capacity = (store?.level ?? 1) > 1 ? 'Expanded' : 'Standard';
	let run = store ? new LinkExchange(0, layout) : null,
		passed = 0;
	return {
		model: {
			// The launch waves follow one another, each on a fresh exchange with a clock of its own.
			advanceTo: byInterval(1000, () => {
				if (!run) return;
				run.tick();
				if (run.done) {
					if (run.snapshot().passed) passed++;
					run = run.next();
				}
			}),
			metrics: () => ({ 'Launch waves passed': passed }),
		},
		interval: 1000, duration: exchangeWaves.length * waveSeconds * 1000,
	};
}
