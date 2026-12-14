import { attach, install, makeInstallation, type Tool, type Installation } from './equipment';
import { fiberMount } from '../factory/topology';
import { openingCatalog } from '../factory/link-exchange';
import { Ownership } from '../game/resources/ownership';
import { LinkMigration, migrationTraffic, limits, strategies, routing as routingStrategy } from './migration-profile';
import { storageSchedule } from './request-schedule';
import { StorageRun, type Access } from '../game/resources/storage-run';
import { lookup as search, type IndexPlan } from '../game/resources/lookup';
import { missingPath, type SimulationPlan } from './simulation-profile';
import type { Dial, Mission } from './runtime';
import type { ProfileFields } from './lab-profiles';
type Film = { language: string; genre: string };
const plans: Record<string, { tool: Tool; path: IndexPlan }> = {
	'DynamoDB': { tool: 'dynamo', path: 'filter' },
	'PostgreSQL': { tool: 'db', path: 'intersect' },
	'DynamoDB · Composite': { tool: 'dynamo', path: 'composite' },
	'PostgreSQL · Composite': { tool: 'db', path: 'composite' },
};
export function lookup(rows: readonly Film[], query: Film, plan: string) {
	return search(rows, query, plans[plan].path, row => row.language, row => row.genre);
}
export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [
		{
			key: 'lookup',
			label: 'Search plan',
			choices: Object.keys(plans),
			help: 'Compare prepared indexes on identical catalogs.',
		},
		{
			key: 'routing',
			label: 'Routing strategy',
			choices: Object.keys(strategies),
			help: 'Preview ownership when a server joins.',
		},
	],
};
const cluster = { tools: ['fiber', 'app', 'db'] as const, fields: { app: ['routing'] } };
export const profiles: Record<string, { tools: readonly Tool[]; fields: ProfileFields }> = {
	'unexpected-query': { tools: ['fiber', 'app', 'db', 'dynamo'], fields: { app: ['lookup'] } },
	'hash-ring': cluster,
	'growing-pains': cluster,
};
export const queryGoal = (id: string) => id === 'new-filter' || id === 'daily-filter';
export const liveGoal = (id: string) => id === 'live-move' || id === 'live-growth';
export const sources = (id: string) => (id === 'live-growth' ? 3 : 4);
export const keys = openingCatalog().map((r) => r.code);
const max = (metric: string, threshold: number) => ({ metric, threshold, maximum: true });
const good = { metric: 'On time (%)', threshold: limits.onTime };
const titles: Record<string, string> = {
	'new-filter': 'Japanese comedies',
	'daily-filter': 'The daily shortlist',
	'move-keys': 'A fifth server',
	'balance-ring': 'Share the ranges',
	'live-move': 'Moving day',
	'live-growth': 'Premiere countdown',
};
export const goals: Omit<Mission, 'tier' | 'start' | 'dials'>[] = Object.entries(titles).map(([id, title]) => ({
	id,
	title,
	mode: liveGoal(id) ? 'live' : 'measure',
	stack: queryGoal(id) ? ['Node.js', 'PostgreSQL', 'DynamoDB'] : ['Node.js', 'PostgreSQL'],
	objective: queryGoal(id)
		? 'Return 95% of complete shortlists within 200 ms. ' +
			(id === 'new-filter' ? 'Use the two existing indexes.' : 'Keep up with the daily feature.')
		: liveGoal(id)
			? 'Verify and switch before the rush. Keep all links current and 95% within 200 ms.'
			: 'Move at most 240 links. ' +
				(id === 'balance-ring'
					? 'Keep the busiest and quietest servers within 80 links.'
					: 'Compare the two ownership maps.'),
	targets: queryGoal(id)
		? [good, max('Indexes maintained', id === 'new-filter' ? 2 : 3)]
		: [
				max('Records moved', limits.moved),
				...(id === 'move-keys' ? [] : [max('Spread (records)', limits.spread)]),
				...(liveGoal(id)
					? [
							good,
							{ metric: 'Verified before rush', threshold: 1 },
							max('Wrong redirects', 0),
							max('Lost updates', 0),
							max('Lease ($/hr)', 8 + 12 * (sources(id) + 1)),
						]
					: []),
			],
}));
export function starter(id: string) {
	const b = makeInstallation(),
		fiber = install(b, 'fiber', fiberMount.x, fiberMount.y),
		app = install(b, 'app', 256, 224);
	attach(b, fiber, app);
	if (queryGoal(id)) {
		app.settings.lookup = id === 'new-filter' ? 'DynamoDB' : 'PostgreSQL';
		attach(b, app, install(b, 'db', 512, 128));
		attach(b, app, install(b, 'dynamo', 512, 352));
	} else {
		app.settings.routing = id === 'live-move' ? 'Virtual nodes' : id === 'balance-ring' ? 'Hash ring' : 'Modulo';
		for (let i = 0; i < sources(id) + (liveGoal(id) ? 0 : 1); i++)
			attach(b, app, install(b, 'db', 512 + (i % 2) * 176, 64 + Math.floor(i / 2) * 176));
	}
	return b;
}
export function solve(id: string, b: Installation) {
	const a = b.nodes.find((n) => n.tool === 'app')!;
	if (queryGoal(id)) a.settings.lookup = id === 'new-filter' ? 'PostgreSQL' : 'DynamoDB · Composite';
	else a.settings.routing = id === 'move-keys' ? 'Hash ring' : 'Virtual nodes';
}
export function migration(id: string, b: Installation, seed: number) {
	const app = b.nodes.find((n) => n.tool === 'app')!,
		dbs = b.nodes
			.filter((n) => n.tool === 'db')
			.map((n) => n.id)
			.sort();
	const n = sources(id),
		spare = dbs[n];
	return new LinkMigration({
		...migrationTraffic,
		keys,
		client: b.nodes.find((n) => n.tool === 'fiber')!.id,
		app: app.id,
		sources: dbs.slice(0, n),
		spare,
		wired: b.links.some(([a, z]) => a === app.id && z === spare),
		seed,
		strategy: routingStrategy(app.settings.routing),
		surge: id === 'live-growth' ? 18000 : 22000,
	});
}
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const timing = { interval: 100, duration: liveGoal(id) ? migrationTraffic.duration : 5000, pace: liveGoal(id) ? 0.5 : 1 };
	const bad = (reason: string) => ({ ...timing, model: missingPath(reason) });
	const fiber = board.nodes.find((n) => n.tool === 'fiber');
	const children = (from: string | undefined, t: Tool) =>
		board.nodes.filter((n) => n.tool === t && board.links.some(([a, z]) => a === from && z === n.id));
	const app = children(fiber?.id, 'app')[0];
	if (!fiber || !app) return bad('Wire Public fiber to Node.js.');
	const dbs = children(app.id, 'db').sort((a, b) => a.id.localeCompare(b.id));
	if (liveGoal(id)) {
		if (dbs.length < sources(id)) return bad('Restore the original servers.');
		const m = migration(id, board, seed);
		return {
			...timing,
			model: {
				planned: [{ at: m.input.surge / 1000, label: 'Premiere' }],
				advanceTo: (t) => m.engine.advanceTo(t),
				metrics: () => ({ ...m.stats(), 'Lease ($/hr)': 8 + 12 * board.nodes.filter((n) => n.tool === 'db').length }),
				floor: () => ({
					board,
					traffic: m.engine.traffic,
					flow: m.engine.traffic.flow,
					replyFlow: m.engine.traffic.replyFlow,
					queue: (n) => m.depth(Number(n.id.replace('db', '')) - 1) || 0,
					condition: () => '',
				}),
				evidence: () => [
					{
						title: 'Migration report',
						columns: ['Checkpoint', 'Result'],
						rows: [
							['Map', m.strategyLabel],
							['Copied', m.status().copied + ' / ' + m.layout.moves.length],
							['Pending edits', String(m.status().pending)],
							['State', m.phase],
						],
						issue: m.status().reason,
					},
				],
				live: m,
			},
		};
	}
	const requests: Access[] = [];
	let details: string[][] = [],
		extra: Record<string, number> = {};
	if (queryGoal(id)) {
		const plan = app.settings.lookup ?? 'DynamoDB',
			store = children(app.id, plans[plan]?.tool)[0];
		if (!store) return bad('Connect the selected store to Node.js.');
		const rows = Array.from({ length: 1000 }, (_, i) => ({
			language: i % 10 ? 'Other' : 'Japanese',
			genre: Math.floor(i / 10) % 10 ? 'Drama' : 'Comedy',
		}));
		const r = lookup(rows, { language: 'Japanese', genre: 'Comedy' }, plan);
		extra = { 'Indexes maintained': r.indexes, 'Records fetched': r.fetched, 'Index entries read': r.entries };
		details = [
			['Index entries', String(r.entries)],
			['Records fetched', String(r.fetched)],
			['Matching trailers', String(r.found.length)],
			['Index writes per new trailer', String(r.indexes)],
		];
		requests.push({
			request: 'Japanese comedy',
			result: String(r.found.length),
			work: r.work,
			valid: r.found.length === 10,
			store: store.id,
		});
	} else {
		if (dbs.length !== 5) return bad('Connect four original servers and one new server.');
		const routing = new Ownership(4, routingStrategy(app.settings.routing)),
			layout = routing.distribution(keys);
		extra = { 'Records moved': layout.moves.length, 'Spread (records)': layout.spread };
		details = dbs.map((n, i) => [n.id, String(layout.loads[i])]);
		for (const k of keys.slice(0, 12))
			requests.push({ request: k, result: k, valid: true, work: 12, store: dbs[routing.owner(k, true)].id });
	}
	const run = new StorageRun(requests, fiber.id, app.id, storageSchedule(timing, id === 'daily-filter' ? 20 : 90), seed);
	return {
		...timing,
		model: {
			planned: run.planned,
			advanceTo: (t) => run.engine.advanceTo(t),
			metrics: () => ({ ...extra, 'On time (%)': run.offered ? (100 * run.good) / run.offered : 0 }),
			evidence: () => [
				{
					title: queryGoal(id) ? 'Work per search' : 'Ownership after expansion',
					columns: queryGoal(id) ? ['Work', 'Count'] : ['Server', 'Links'],
					rows: details,
				},
			],
			floor: () => ({
				board,
				traffic: run.engine.traffic,
				flow: run.engine.traffic.flow,
				replyFlow: run.engine.traffic.replyFlow,
				queue: (n) => run.depth(n.id),
				condition: () => '',
			}),
		},
	};
}
