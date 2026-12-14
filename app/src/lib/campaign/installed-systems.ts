import { editDelayMs, editOffsets, forecastSurgeStart, rushOffsets } from '../factory/workload';
import { surgeLength } from '../factory/surges';
import { measureFactory, qualifyFactory } from '../factory/engine';
import type { HttpDesign } from '../factory/http-service';
import type { Board, Offer } from '../factory/topology';
import { defaultPooler } from '../factory/connection-pool';
import type { Drill } from '../redundancy/scenarios';
import { capacityAfterAppLoss, finishAt, gradeCases } from '../redundancy/trial';
import { cacheModeOf, equipment, lease, type Installation, type Installed, type Tool } from './equipment';
import type { Experiment } from './experiment';
import { commitDuringCut, redirectRush } from './installed-services';
import { incidentSimulation, modelFor } from './models';
import { gatewayLesson } from './network-lessons';
import type { PlayableModel, Settings } from './runtime';
import { byInterval } from '../game/model-run';
import { OutageCases } from './outage-cases';
import { startSimulation, missingPath, webInterval, webPace, webSpeeds, type SimulationPlan } from './simulation-profile';
import { storageProbe } from './storage-probe';
import { cacheWriteChoices, evictionEntries, InstalledGraph, owner, poolWaitTimes, recipeById, receiverSettings } from './workshop-design';

export function webBoard(board: Installation): Board {
	const nodes = board.nodes.filter((n) =>
		['fiber', 'app', 'db', 'mysql', 'cache', 'replica', 'router', 'gateway', 'pool'].includes(n.tool),
	);
	const ids = new Set(nodes.map((n) => n.id));
	return {
		...board,
		nodes: nodes.map((n) => ({
			...n,
			// Campaign PgBouncer shares the generic device kind; the web engine routes it as a connection pooler.
			kind: n.tool === 'pool' ? 'pooler' : n.kind,
			cacheMode: cacheModeOf(n.tool),
			connections: n.tool === 'pool' ? poolerConnections(n.settings) : undefined,
			maxConnections: n.settings.maxConnections ? Number(n.settings.maxConnections) : undefined,
			cacheWrites: n.tool === 'cache' ? cacheWriteChoices[n.settings.writes as keyof typeof cacheWriteChoices] : undefined,
			flushMs: n.tool === 'cache' && n.settings.flush ? Number(n.settings.flush) * 1000 : undefined,
			cachePolicy:
				n.tool === 'cache'
					? {
							entries: 32,
							eviction: n.settings.eviction === 'Least recently used' ? 'lru' : 'fifo',
							ttl: Number(n.settings.ttl ?? 8),
						}
					: undefined,
		})),
		links: board.links.filter(([a, b]) => ids.has(a) && ids.has(b)),
		authorPrimary: nodes.find((n) => n.tool === 'app')?.settings.author !== 'Shared read path',
	};
}
/** PgBouncer's server pool from its inspector settings; unset fields keep PgBouncer's own defaults. */
function poolerConnections(settings: Settings) {
	return {
		pool: Number(settings.connections ?? defaultPooler.pool),
		waitMs: settings.waitTimeout ? Number(settings.waitTimeout) : defaultPooler.waitMs,
	};
}
export function hasServingSpare(board: Installation) {
	return capacityAfterAppLoss({ board: webBoard(board) }) > 0;
}

function servingBoard(board: Installation, graph: InstalledGraph): Board {
	const web = webBoard(board),
		reachable = new Set(graph.reachable().map((n) => n.id));
	const replicasFor = (tools: string[]) =>
		new Set(
			board.nodes
				.filter((n) => tools.includes(n.tool) && reachable.has(n.id))
				.flatMap((n) => graph.outputsOf(n).map((peer) => peer.id)),
		);
	const readable = replicasFor(['app']),
		replicated = replicasFor(['mysql', 'db']);
	web.nodes = web.nodes.filter(
		(n) => reachable.has(n.id) && (n.kind !== 'replica' || (readable.has(n.id) && replicated.has(n.id))),
	);
	const devices = new Set(web.nodes.map((n) => n.id));
	web.links = web.links.filter(([a, b]) => devices.has(a) && devices.has(b));
	return web;
}

export function factoryPlan(offer: Offer, board: Installation, seed: number): SimulationPlan {
	const rent = lease(board);
	const replay = measureFactory(webBoard(board), offer, seed, undefined, webInterval);
	let frame = replay.next();
	let qualification: ReturnType<typeof qualifyFactory>;
	const bursts = rushOffsets(offer);
	const incident = !frame.done && frame.value.surges.incident;
	const planned = [
		{ at: forecastSurgeStart, label: bursts.includes(0) ? 'Traffic burst' : 'Peak traffic' },
		...bursts.filter(offset => offset > 0).map(offset => ({ at: forecastSurgeStart + offset, label: 'Traffic burst' })),
		...editOffsets.map(offset => ({ at: forecastSurgeStart + offset + editDelayMs / 1000, label: offer.audience === 'shop' ? 'Price edit' : 'Record edit' })),
		...(incident ? [{ at: incident.start, label: 'Incident begins' }, { at: incident.end, label: 'Incident ends' }] : []),
	];
	return {
		model: {
			planned,
			liveMetrics() {
				const surge = frame.done ? undefined : frame.value.surges;
				return {
					'Timely reads (%)': surge?.score(offer) ?? NaN,
					'Fresh author rereads': surge?.counts.fresh ?? 0,
					'Stale public replies': surge?.counts.reads ? surge.counts.staleReads : NaN,
					'Installed lease ($/hr)': rent,
				};
			},
			// The measurement yields one frame per slice of the factory's clock.
			advanceTo: byInterval(webInterval, () => {
				if (!frame.done) {
					frame = replay.next();
					if (frame.done && offer.hazard) qualification = qualifyFactory(webBoard(board), offer, seed);
				}
			}),
			metrics() {
				const r = frame.done ? frame.value.result : frame.value.surges.last;
				return {
					'Timely reads (%)': r?.score ?? 0,
					'Fresh author rereads': r?.metrics?.authors ?? 0,
					...(offer.hazard
						? {
								'Qualified fault cases (%)': qualification?.tested
									? (100 * qualification.passed) / qualification.tested
									: 0,
							}
						: {}),
					'Stale public replies': r?.staleReads ?? 0,
					'Refused connections': r?.metrics?.connectionRefusals ?? 0,
					'Pool timeouts': r?.metrics?.poolTimeouts ?? 0,
					'Peak database connections': r?.metrics?.peakDbConnections ?? 0,
					'Database query speed at peak (%)': r?.metrics?.dbLowestSpeed ?? 100,
					'Database cores busy at peak (%)': r?.metrics?.dbPeakCoresBusy ?? 0,
					'Database asked at peak (/s)': r?.metrics?.dbPeakAsked ?? 0,
					'Database answered at peak (/s)': r?.metrics?.dbPeakAnswered ?? 0,
					'Cache invalidations': r?.metrics?.invalidations ?? 0,
					'Lost writes': r?.metrics?.lostWrites ?? 0,
					'Installed lease ($/hr)': rent,
				};
			},
			floor: () => ({
				board,
				flow: frame.done ? new Map() : frame.value.flow,
				replyFlow: frame.done ? new Map() : frame.value.replyFlow,
				traffic: frame.done ? undefined : frame.value.traffic,
				queue: (n) => (frame.done ? 0 : frame.value.queue(n)),
				condition: (id) => (frame.done ? '' : frame.value.condition(id)),
				cache: (id) => (frame.done ? undefined : frame.value.cacheReading(id)),
				connections: (id) => (frame.done ? undefined : frame.value.connectionReading(id)),
			}),
		},
		interval: webInterval, pace: webPace, speeds: webSpeeds, duration: (forecastSurgeStart + surgeLength + 1) * 1000,
	};
}

/**
 * An outage drill on the installed floor: every fault case plays side by side on the shared loop, the floor shows
 * the first, and the grade is read when they are over.
 */
export function redundancyPlan(drill: Drill, board: Installation, seed: number): SimulationPlan {
	const graph = new InstalledGraph(board);
	if (!graph.receiver('db'))
		return { model: missingPath('No primary can receive the publication.'), interval: 1000, duration: 1000 };
	const gateway = graph.receiver('gateway')?.settings;
	const design = {
		board: webBoard(board),
		sites: Object.fromEntries(board.nodes.map((n) => [n.id, n.settings.site ?? 'Site A'])),
		probe: Number(gateway?.probe ?? 0),
		misses: Number(gateway?.misses ?? 1),
		successes: Number(gateway?.successes ?? 1),
		promote: graph.receiver('replica')?.settings.promotion === 'Promote replica',
		synchronous: graph.receiver('db')?.settings.commit === 'Wait for replica',
	};
	const rent = lease(board);
	const cases = new OutageCases(design, drill, seed);
	let results: ReturnType<typeof gradeCases> | undefined;
	return {
		model: {
			advanceTo(ms) {
				cases.advanceTo(ms);
				if (cases.done) results = gradeCases(design, drill, cases.trials.map(trial => trial.snapshot()));
			},
			planned: cases.planned,
			liveMetrics: () => ({ 'Installed lease ($/hr)': rent }),
			events: () => cases.events(),
			// A design with nothing that can fail has no case to show.
			floor: cases.visible ? () => cases.floor(board) : undefined,
			metrics: () => ({
				'Installed lease ($/hr)': rent,
				'Qualified fault cases (%)': results?.results.length
					? (100 * results.results.filter((r) => r.passed).length) / results.results.length
					: 0,
			}),
			evidence: () => [
				{
					title: 'Outage qualification',
					columns: ['Target', 'Result'],
					issue: results?.results.find(r => !r.passed)?.firstIssue || undefined,
					rows:
						results?.results.map((r) => [r.label, r.passed ? 'Passed' : r.firstIssue || 'Missed deadline']) ?? [],
				},
			],
		},
		...(cases.visible ? { interval: webInterval, pace: webPace, speeds: webSpeeds, duration: finishAt * 1000 } : { interval: 1000, duration: 1000 }),
	};
}

interface ReceiverContext {
	readonly board: Installation;
	readonly graph: InstalledGraph;
	readonly receiver: Installed;
	readonly settings: Settings;
}

interface ReceiverBinding {
	readonly requires?: { tool: Tool; issue: string };
	/** A board check that needs more than one direct cable; returns the missing-path message. */
	readonly issue?: (context: Pick<ReceiverContext, 'graph' | 'receiver'>) => string | undefined;
	readonly read?: (context: ReceiverContext) => void;
	readonly model?: (context: ReceiverContext) => PlayableModel;
	readonly unfilteredBoard?: boolean;
}

/** Where a cache's misses are served: its own database for read-through caches, the caller's for cache-aside. */
function cacheOrigin(graph: InstalledGraph, cache: Installed) {
	if (cacheModeOf(cache.tool) !== 'cache-aside') return graph.downstream(cache, 'db');
	const callers = graph.reachable().filter(node => graph.outputsOf(node).includes(cache));
	for (const caller of callers) {
		const origin = graph.downstream(caller, 'db')
			?? graph.outputsOf(caller).filter(node => node.tool === 'pool').map(pool => graph.downstream(pool, 'db')).find(Boolean);
		if (origin) return origin;
	}
}
const replicaPath = { tool: 'replica', issue: 'No replica received the publication.' } as const;
const applicationStorage = { requires: { tool: 'db', issue: 'App requests could not reach the database.' } } as const;
const nativeBindings: Readonly<Partial<Record<Extract<Experiment['model'], string>, ReceiverBinding>>> = {
	scale: applicationStorage,
	growth: applicationStorage,
	drain: applicationStorage,
	access: { requires: { tool: 'db', issue: 'The service could not reach its records.' } },
	gateway: { requires: { tool: 'app', issue: 'No serving app received the forwarded requests.' } },
	replication: { requires: replicaPath },
	pool: {
		requires: { tool: 'db', issue: 'The pool has no database connections.' },
		read({ receiver, settings }) {
			const chosenWait = Number(receiver.settings.waitTimeout);
			settings.waitTimeout = String(poolWaitTimes.find(ms => ms === chosenWait) ?? poolWaitTimes[0]);
		},
	},
	eviction: {
		issue: ({ graph, receiver }) => cacheOrigin(graph, receiver) ? undefined
			: cacheModeOf(receiver.tool) === 'cache-aside'
				? receiver.label + ' does not fetch from a database. Connect the app that calls it to the database too.'
				: 'Cache misses could not reach origin.',
		unfilteredBoard: true,
		read({ board, graph, receiver, settings }) {
			settings.eviction = receiver.settings.eviction ?? 'First in, first out';
			settings.entries = String(evictionEntries(receiver.level));
			settings.cacheLease = String(board.nodes.reduce((cost, node) =>
				cost + (node.tool === 'cache' ? equipment.cache.price * node.level : 0), 0));
			const origin = cacheOrigin(graph, receiver);
			if (origin) settings.cacheOrigin = origin.id;
			settings.cacheNode = receiver.id;
			const caller = graph.reachable().find(node => graph.outputsOf(node).includes(receiver));
			if (caller) settings.cacheCaller = caller.id;
		},
	},
	guestbook: {
		model({ board }) {
			const apps = board.nodes.filter(node => node.tool === 'app');
			const hostStorage: HttpDesign['hostStorage'] = Object.fromEntries(apps.map(node => [
				node.id, node.settings.destination === 'Embedded SQLite' ? { kind: 'module', id: 'sqlite' } : { kind: 'remote' },
			]));
			const appModules = Object.fromEntries(apps.map(node => [
				node.id, [{ id: 'sqlite', kind: 'sqlite' as const, open: !!node.modules?.some(module => module.art === 'sqlite') }],
			]));
			return storageProbe({ board: webBoard(board), hostStorage, appModules }, 'signature-1');
		},
	},
	edgeRouting: {
		model({ board, settings }) {
			const endpoints = Object.fromEntries(board.nodes.filter(node => node.tool === 'app')
				.map(node => [node.id, node.settings.endpoint ?? '/api/feed']));
			return gatewayLesson(settings.route === 'Match endpoint', { board: webBoard(board), endpoints });
		},
	},
};

export function recipePlan(recipe: Experiment, model: PlayableModel): SimulationPlan {
	return { model, interval: recipe.interval ?? 1000, duration: recipe.duration * 1000, events: recipe.events };
}

export function receiverPlan(recipe: Experiment, board: Installation, seed: number, override?: ReceiverBinding) {
	const graph = new InstalledGraph(board);
	const tool = owner(recipe);
	const receiver = graph.receiver(tool);
	if (!receiver) return recipePlan(recipe, missingPath('No connected ' + equipment[tool].name + ' received the workload.'));
	const model = recipe.model;
	const binding = override ?? (typeof model === 'string' ? nativeBindings[model] : undefined);
	const requirement = binding?.requires;
	if (requirement && !graph.downstream(receiver, requirement.tool))
		return recipePlan(recipe, missingPath(requirement.issue));
	const issue = binding?.issue?.({ graph, receiver });
	if (issue) return recipePlan(recipe, missingPath(issue));
	const settings = receiverSettings(recipe, receiver);
	const context = { board, graph, receiver, settings };
	binding?.read?.(context);
	const args = { ...settings, workloadSeed: String(seed) };
	const played = binding?.model?.(context) ?? (typeof model === 'string'
		? modelFor(model)?.(args, binding?.unfilteredBoard ? board : servingBoard(board, graph))
			?? missingPath('No simulation is installed for this workload.')
		: incidentSimulation(model, args));
	return recipePlan(recipe, played);
}

export const commitBinding: ReceiverBinding = {
	requires: replicaPath,
	model: ({ board, receiver }) => commitDuringCut(webBoard(board), receiver.id, receiver.settings.commit === 'Wait for replica'),
};

export function ingressPlan(recipe: Experiment, board: Installation, seed: number): SimulationPlan {
	const limits = Object.fromEntries(board.nodes.filter(node => node.tool === 'gateway')
		.map(node => [node.id, Number(receiverSettings(recipe, node).limit)])
		.filter(([, limit]) => Number.isFinite(limit)));
	// Run the earlier acceptance checks separately so probes don't change the surge.
	const checks: Record<string, number> = {};
	for (const id of ['api-gateway', 'the-night-shift-policy']) {
		const previous = recipeById.get(id)!;
		const run = startSimulation({ prepare: () => receiverPlan(previous, board, seed) }, {}, seed);
		run.finish();
		const readings = run.snapshot();
		for (const target of previous.targets) checks[target.metric] = readings[target.metric] ?? 0;
	}
	const rush = redirectRush(webBoard(board), limits);
	return {
		model: { ...rush, metrics: () => ({ ...rush.metrics(), ...checks }) },
		interval: 1000, duration: recipe.duration * 1000,
	};
}
