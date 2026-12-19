import { ClassStats } from '../factory/class-stats';
import { Factory } from '../factory/engine';
import { newService } from '../factory/service';
import type { FloorState } from '../factory/floor-state';
import type { Board, Machine, Offer } from '../factory/topology';
import { classArrivals, type RequestClass, type Trace } from '../factory/workload';
import type { SiteOutage } from '../game/engine/faults';
import { lease, type Installation } from './equipment';
import { webBoard } from './installed-systems';

type Tool = Installation['nodes'][number]['tool'];

/** Tools that run background jobs and media on the floor engine, beyond the web machines `webBoard` keeps. */
const mediaTools: Readonly<Partial<Record<Tool, Board['nodes'][number]['kind']>>> = {
	object: 'object',
	queue: 'broker',
	encode: 'encoder',
	render: 'encoder',
	cdn: 'edge',
	log: 'stream',
	report: 'olap',
};

/** A job queue's "Takes" setting, as the lane it admits. "All jobs" admits every lane. */
export const laneChoices: Readonly<Record<string, string | undefined>> = {
	'All jobs': undefined,
	'Final renders': 'final',
	'Preview renders': 'preview',
};
/** A render node's "Checks first" setting, as the lane whose queue its slots try first. */
export const firstChoices: Readonly<Record<string, string>> = {
	'Final queue': 'final',
	'Preview queue': 'preview',
};

/** One render node renders one frame set at a time per capacity level. */
const renderSlots = 1;

function mediaMachine(n: Installation['nodes'][number]): Machine {
	const machine: Machine = { ...n, kind: mediaTools[n.tool]! };
	if (n.tool === 'queue') machine.lane = laneChoices[n.settings.lane ?? 'All jobs'];
	if (n.tool === 'render') {
		machine.slots = renderSlots;
		machine.first = firstChoices[n.settings.first ?? 'Final queue'];
	}
	return machine;
}

/** The installed floor as the engine runs it: the web machines plus the media and job machines, under their engine kinds. */
export function mediaBoard(board: Installation): Board {
	const web = webBoard(board);
	const media = board.nodes.filter(n => mediaTools[n.tool]).map(mediaMachine);
	const ids = new Set([...web.nodes, ...media].map(n => n.id));
	return { ...web, nodes: [...web.nodes, ...media], links: board.links.filter(([a, b]) => ids.has(a) && ids.has(b)) };
}

/** What a level of request classes asks of the floor: its traffic and its budget. */
export interface ClassProfile {
	readonly id: string;
	readonly title: string;
	readonly objective: string;
	readonly client: string;
	/** Use the complete finite window for percentiles when the shift has an end. */
	readonly seconds?: number;
	/** Keys requests are drawn from: videos in a library, shots in a film. */
	readonly keys: number;
	/** Most the floor may cost per hour. */
	readonly budget: number;
	readonly classes: readonly RequestClass[];
}

/** How many jobs of class `id` the act sends in its first `seconds` (the whole run by default). */
export function jobsSent(act: { readonly classes: readonly RequestClass[]; readonly seconds: number }, id: string, seconds = act.seconds) {
	const c = act.classes.find(c => c.id === id);
	if (!c) return 0;
	let sent = 0;
	for (let sec = 0; sec < Math.min(seconds, act.seconds); sec++) sent += classArrivals(c, sec);
	return sent;
}

/** A request class's percentile, or NaN before any of its requests has replied, so an empty run never passes. */
export function classPercentile(stats: ClassStats, id: string, p: number) {
	return stats.completed(id) - stats.failed(id) > 0 ? stats.percentile(id, p) : NaN;
}

/**
 * Runs a level's request classes on the installed floor, on the shared factory engine. Every request is a real one:
 * the same machines serve every class, and the stats record what each class got. A level reads `stats` for its
 * metrics and hands `floor` to the shell.
 */
export function classRun(profile: ClassProfile, board: Installation, seed: number, outages: readonly SiteOutage[] = []) {
	const offer: Offer = {
		id: profile.id, name: profile.title, client: profile.client, number: '', description: profile.objective,
		peak: 0, hot: 0, keys: profile.keys, budget: profile.budget, reward: 0, mix: '',
	};
	const sim = new Factory(mediaBoard(board), offer, seed, newService('online'), {
		readsPerSecond: () => 0, hot: 0, classes: profile.classes, outages: [...outages],
	});
	// One input can contribute at most one measured sample to each series.
	// Bound whole-shift results by offers without preallocating that space.
	let samples: number | undefined;
	if (profile.seconds !== undefined) {
		samples = 0;
		for (const c of profile.classes)
			for (let sec = 0; sec < profile.seconds; sec++) samples += classArrivals(c, sec);
		samples = Math.max(1, samples);
	}
	const stats = new ClassStats(profile.classes, samples);
	sim.workloadReplyObserved = (trace: Trace) => stats.observe(trace);
	const floor = (): FloorState => ({
		board,
		flow: sim.flow,
		replyFlow: sim.replyFlow,
		traffic: sim.traffic,
		// The floor shows the campaign's machines; the engine's own copy carries the kind it runs as.
		queue: n => sim.queue(sim.board.nodes.find(node => node.id === n.id) ?? n),
		condition: id => sim.condition(id),
		cache: id => sim.cacheReading(id),
		connections: id => sim.connectionReading(id),
	});
	return { sim, stats, rent: lease(board), floor };
}
