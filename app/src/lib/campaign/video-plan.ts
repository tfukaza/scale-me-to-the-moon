import { ClassStats, egressHourly } from '../factory/class-stats';
import { Factory } from '../factory/engine';
import { newService } from '../factory/service';
import type { Board, Offer } from '../factory/topology';
import type { Trace } from '../factory/workload';
import type { SiteOutage } from '../game/engine/faults';
import { lease, type Installation } from './equipment';
import { webBoard } from './installed-systems';
import type { SimulationPlan } from './simulation-profile';
import { webInterval, webPace, webSpeeds } from './simulation-profile';
import { hoursPerMonth, videoMetrics as m, type VideoAct } from './video-acts';

/** Tools of a video site the floor engine runs, beyond the web machines `webBoard` keeps. */
const mediaTools: Readonly<Partial<Record<Installation['nodes'][number]['tool'], Board['nodes'][number]['kind']>>> = {
	object: 'object',
	queue: 'broker',
	encode: 'encoder',
	cdn: 'edge',
	log: 'stream',
	report: 'olap',
};

/** The installed floor as the engine runs it: the web machines plus the media machines, under their engine kinds. */
export function videoBoard(board: Installation): Board {
	const web = webBoard(board);
	const media = board.nodes.filter(n => mediaTools[n.tool]).map(n => ({ ...n, kind: mediaTools[n.tool]! }));
	const ids = new Set([...web.nodes, ...media].map(n => n.id));
	return { ...web, nodes: [...web.nodes, ...media], links: board.links.filter(([a, b]) => ids.has(a) && ids.has(b)) };
}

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

const offerFor = (act: VideoAct): Offer => ({
	id: act.id, name: act.title, client: 'Copper Pot', number: '', description: act.objective,
	peak: 0, hot: 0, keys: act.videos, budget: act.budget, reward: 0, mix: '',
});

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

/** A request class's percentile, or NaN before any of its requests has replied, so an empty run never passes. */
function percentile(stats: ClassStats, id: string, p: number) {
	return stats.completed(id) - stats.failed(id) > 0 ? stats.percentile(id, p) : NaN;
}

/**
 * Runs one act of the video site on the installed floor. Every request is a real one on the shared factory engine,
 * so an upload transcoded on an app server holds the same processor the watch pages need.
 */
export function videoPlan(act: VideoAct, board: Installation, seed: number): SimulationPlan {
	const sim = new Factory(videoBoard(board), offerFor(act), seed, newService('online'), {
		readsPerSecond: () => 0, hot: 0, classes: act.classes, outages: drillOutages(act, board),
	});
	const stats = new ClassStats(act.classes);
	sim.workloadReplyObserved = (trace: Trace) => stats.observe(trace);
	const rent = lease(board);
	const duration = act.seconds * 1000;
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
			[m.uploadsProcessing]: Math.max(0, received - stats.ready - stats.lostAfterReceipt),
			[m.readyP95]: stats.ready ? Math.round(stats.readyPercentile(95) / 100) / 10 : NaN,
			[m.viewsCounted]: stats.viewsCounted,
			[m.countDelay]: Math.round(stats.worstCountDelay() / 100) / 10,
			[m.failed]: Math.round(10 * stats.failedShare()) / 10,
			[m.egress]: egress,
			[m.lease]: rent,
			[m.cost]: Math.round(100 * (rent + egress)) / 100,
		};
	};
	return {
		component: {
			step(time) { sim.advanceTo(time + webInterval); },
			apply() {},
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
			floor: () => ({
				board,
				flow: sim.flow,
				replyFlow: sim.replyFlow,
				traffic: sim.traffic,
				// The floor shows the campaign's machines; the engine's own copy carries the kind it runs as.
				queue: n => sim.queue(sim.board.nodes.find(node => node.id === n.id) ?? n),
				condition: id => sim.condition(id),
				cache: id => sim.cacheReading(id),
				connections: id => sim.connectionReading(id),
			}),
		},
		interval: webInterval, pace: webPace, speeds: webSpeeds, duration,
	};
}
