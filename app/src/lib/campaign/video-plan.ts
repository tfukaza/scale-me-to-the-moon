import { egressHourly } from '../factory/class-stats';
import { BatchJournal } from '../game/resources/batch-journal';
import type { Trace } from '../factory/workload';
import type { Factory } from '../factory/engine';
import type { SiteOutage } from '../game/engine/faults';
import { classPercentile as percentile, classRun, jobsSent } from './class-run';
import type { Installation } from './equipment';
import type { SimulationPlan } from './simulation-profile';
import { webInterval, webPace, webSpeeds } from './simulation-profile';
import { hoursPerMonth, videoMetrics as m, type VideoAct } from './video-acts';

/**
 * Machines that sit in one site and go down with it. The edge network, object storage and the managed queue, log,
 * workers and analytics store span every site, as the cloud's managed services do; the fiber is the internet.
 */
const zonal: ReadonlySet<Installation['nodes'][number]['tool']> = new Set(['router', 'gateway', 'app', 'db', 'replica', 'cache', 'pool']);

/** The act's zone drill as outages of the installed machines in each site. A machine with no site is in Site A. */
export function drillOutages(act: VideoAct, board: Installation): SiteOutage[] {
	return (act.drill ?? []).map(({ site, from, until }) => ({
		site, start: from * 1000, end: until * 1000,
		machines: new Set(board.nodes.filter(n => zonal.has(n.tool) && (n.settings.site ?? 'Site A') === site).map(n => n.id)),
	}));
}

/** What each scorecard row grades: an area of the design and the targets that measure it. */
export const scorecardAreas: readonly { readonly area: string; readonly metrics: readonly string[] }[] = [
	{ area: 'Watching', metrics: [m.pageP99, m.segmentP99] },
	{ area: 'Uploads', metrics: [m.uploadP95, m.readyP95] },
	{ area: 'View counts', metrics: [m.countDelay] },
	{ area: 'Zone failure', metrics: [m.failed] },
	{ area: 'Cost', metrics: [m.monthly] },
];

/**
 * The interviewer's scorecard: each area is Strong when every target in it has at least a third of its limit to
 * spare, Meets when every target holds, and Misses otherwise.
 */
export function grade(act: VideoAct, metrics: Readonly<Record<string, number | undefined>>, names: readonly string[]) {
	const limits = new Map(act.targets.map(t => [t.metric, t.threshold]));
	const graded = names.filter(name => limits.has(name));
	const value = (name: string) => metrics[name] ?? NaN;
	if (!graded.every(name => value(name) <= limits.get(name)!)) return 'Misses';
	return graded.every(name => value(name) <= limits.get(name)! * 2 / 3) ? 'Strong' : 'Meets';
}

function scorecard(act: VideoAct, metrics: Readonly<Record<string, number>>) {
	const limits = new Map(act.targets.map(t => [t.metric, t.threshold]));
	return {
		title: 'Interview scorecard',
		columns: ['Area', 'Measured', 'Grade'],
		rows: scorecardAreas.map(({ area, metrics: names }) => {
			const graded = names.filter(name => limits.has(name));
			const measured = graded.map(name => name.replace(/ \(.*\)$/, '') + ' ' + (Number.isFinite(metrics[name]) ? metrics[name] : '—')).join(' · ');
			return [area, measured, grade(act, metrics, names)];
		}),
	};
}

/**
 * Runs one act of the video site on the installed floor. Every request is a real one on the shared factory engine,
 * so an upload transcoded on an app server holds the same processor the watch pages need.
 */
export function videoPlan(
	act: VideoAct, board: Installation, seed: number, observe?: (trace: Trace) => void, batches?: BatchJournal,
	visits?: Pick<Factory, 'workloadStarted' | 'workloadPickup'>,
): SimulationPlan {
	const { sim, stats, rent, floor } = classRun({ id: act.id, title: act.title, objective: act.objective, client: 'Copper Pot',
		keys: act.videos, seconds: act.seconds, budget: act.budget, classes: act.classes }, board, seed, drillOutages(act, board));
	// Include every installed log, even when only one has a visible replay.
	const journals = new Map<string, BatchJournal>();
	for (const n of board.nodes) if (n.tool === 'log') {
		const connected = board.links.some(([from, to]) => from === n.id &&
			board.nodes.some(target => target.id === to && (target.tool === 'report' || target.tool === 'db')));
		journals.set(n.id, batches?.source === n.id ? batches : new BatchJournal(n.id, connected));
	}
	sim.batchJournals = journals;
	sim.workloadStarted = visits?.workloadStarted;
	sim.workloadPickup = visits?.workloadPickup;
	// A replay may sample the same completed requests that feed the scorecard.
	if (observe) {
		const record = sim.workloadReplyObserved;
		sim.workloadReplyObserved = trace => { record?.(trace); observe(trace); };
	}
	const duration = act.seconds * 1000;
	// A submission still waiting for a reply has no completed trace.
	const uploads = jobsSent(act, 'upload');
	// Pages, segments and view events can arrive in the same wave. Show one marker.
	const waves = new Map<number, string>();
	for (const request of act.classes) {
		for (const rush of request.rushes ?? []) {
			waves.set(rush.from, request.op === 'upload' ? 'Upload rush' : 'Viewer rush');
		}
	}
	const readMetrics = (): Record<string, number> => {
		const seconds = Math.max(1, Math.min(sim.now, duration) / 1000);
		const egress = egressHourly(stats.egressMB, seconds);
		const received = stats.completed('upload') - stats.failed('upload');
		return {
			[m.pageP95]: percentile(stats, 'page', 95),
			[m.pageP99]: percentile(stats, 'page', 99),
			[m.segmentP99]: percentile(stats, 'segment', 99),
			[m.monthly]: Math.round((rent + egress) * hoursPerMonth),
			[m.segmentP95]: percentile(stats, 'segment', 95),
			[m.uploadP95]: percentile(stats, 'upload', 95),
			[m.uploadsStored]: stats.ready,
			[m.uploadsFailed]: stats.failed('upload') + stats.lostAfterReceipt,
			[m.uploadsAwaitingReceipt]: sim.now < duration ? NaN : uploads - stats.completed('upload'),
			[m.uploadsProcessing]: Math.max(0, received - stats.ready - stats.lostAfterReceipt),
			[m.readyP95]: stats.ready ? Math.round(stats.readyPercentile(95) / 100) / 10 : NaN,
			[m.viewsCounted]: stats.viewsCounted,
			[m.countDelay]: stats.worstCountDelay(Math.min(sim.now, duration), journals.values()) / 1000,
			[m.failed]: Math.round(10 * stats.failedShare()) / 10,
			[m.egress]: egress,
			[m.lease]: rent,
			[m.cost]: Math.round(100 * (rent + egress)) / 100,
		};
	};
	return {
		model: {
			planned: [
				...Array.from(waves, ([at, label]) => ({ at, label })),
				...(act.drill ?? []).flatMap(({ site, from, until }) => [
					{ at: from, label: site + ' offline' }, { at: until, label: site + ' back online' },
				]),
			],
			advanceTo(ms) { sim.advanceTo(ms); },
			metrics: readMetrics,
			evidence() {
				const tables = act.scorecard ? [scorecard(act, readMetrics())] : [];
				return [...tables, {
					title: 'Slowest or failed request by class',
					columns: ['Class', 'Replied', 'Failed', 'p95', 'Worst'],
					rows: act.classes.map(c => {
						const worst = stats.worst(c.id);
						return [c.label, String(stats.completed(c.id) - stats.failed(c.id)), String(stats.failed(c.id)),
							stats.completed(c.id) ? stats.percentile(c.id, 95) + ' ms' : '—',
							worst ? worst.failure ?? worst.ms + ' ms' : '—'];
					}),
				}];
			},
			floor,
		},
		interval: webInterval, pace: webPace, speeds: webSpeeds, duration,
	};
}
