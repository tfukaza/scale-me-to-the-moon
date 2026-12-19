import { LinkExchange, preset, waveSeconds, type ExchangeDemand } from '../factory/link-exchange';
import type { Mission } from './runtime';
import type { Installation } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';

type Goal = Omit<Mission, 'tier' | 'start' | 'dials'>;
interface LinkProfile {
	title: string;
	wave: number;
	layout: 'single' | 'sharded' | 'configurable';
	demand: Omit<ExchangeDemand, 'client' | 'app' | 'store' | 'servers' | 'cache' | 'cacheSeconds'>;
	planned: { at: number; label: string }[];
	budget?: number;
	requireVisibility?: boolean;
}
const singleStore: LinkProfile = {
	title: 'Printing tickets', wave: 1, layout: 'single',
	demand: { bursts: [], publishDeadlineMs: 60, checkCreatorVisibility: true },
	planned: [{ at: 0, label: 'First redirects' }],
};
const profiles: Record<string, LinkProfile> = {
	'follow-link': singleStore,
	'creator-links': { ...singleStore, title: 'Where is my link?', requireVisibility: true },
	'split-links': {
		title: 'The festival rush', budget: 48, wave: 1, layout: 'sharded',
		demand: { bursts: [1, 6, 11], extraWrites: 1, burstDurationMs: 500 },
		planned: [1, 6, 11].map(at => ({ at, label: 'Publishing rush' })),
	},
	'big-publisher': {
		title: 'One enormous publisher', budget: 56, wave: 2, layout: 'configurable',
		demand: { bursts: [] },
		planned: [{ at: 0, label: 'Launch Desk publishes' }],
	},
	'hot-link': {
		title: 'One link goes viral', budget: 53, wave: 2, layout: 'configurable',
		demand: {
			bursts: [1, 2, 6, 7, 11, 12], repeatCount: 8, repeatedCode: 'k7x',
			correction: { at: 1900, code: 'k7x', destination: '/concert/live' },
		},
		planned: [
			{ at: 1, label: 'k7x shared' }, { at: 1.9, label: 'Destination edited' },
			{ at: 6, label: 'k7x shared' }, { at: 11, label: 'k7x shared' },
		],
	},
};
const redirects = 'Timely redirects (%)', writes = 'Timely publishes (%)', pages = 'Timely creator pages (%)', rent = 'Storage lease ($/hr)';
const prompt = 'Publishes within 60 ms (%)', visible = 'Visible at confirmation (%)';
const spec = (id: string, { title, budget, layout, requireVisibility }: LinkProfile): Goal => {
	const configurable = layout === 'configurable', sharding = layout === 'sharded';
	const fast = layout === 'single' && !requireVisibility;
	const targets = [redirects, fast ? prompt : writes];
	if (!fast) targets.push(pages);
	return {
		id, title, gradingVersion: configurable || sharding ? 4 : 3, measurementVersion: configurable || sharding ? 4 : 3,
		objective: fast
			? 'Confirm 95% of publishes within 60 ms and redirect 95% of visitors correctly within 200 ms.'
			: 'Deliver at least 95% of redirects, publishes and creator pages each correctly within 200 ms. ' +
				(requireVisibility ? 'Every link must appear on the dashboard at confirmation.' : 'Keep storage at $' + budget + '/hr or less.'),
		stack: ['Node.js', 'PostgreSQL', ...(configurable ? ['Redis'] : sharding ? [] : ['DynamoDB'])],
		targets: [...targets.map(metric => ({ metric, threshold: 95 })),
			...(requireVisibility ? [{ metric: visible, threshold: 100 }] : []),
			...(budget !== undefined ? [{ metric: rent, threshold: budget, maximum: true }] : [])],
		observations: configurable ? ['Peak shard queue', 'Redis hits', 'Stale redirects', 'Stale creator pages']
			: sharding ? ['Peak shard queue'] : [fast ? visible : prompt],
	};
};
export const goals: readonly Goal[] = Object.entries(profiles).map(([id, profile]) => spec(id, profile));
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const interval = 100, duration = waveSeconds * 1000;
	const invalid = (reason: string) => ({ interval, duration, model: missingPath(reason) });
	const fiber = board.nodes.find(n => n.tool === 'fiber');
	const next = (source: string | undefined, tool: string) => board.nodes.find(n =>
		n.tool === tool && board.links.some(([a,b]) => a === source && b === n.id));
	const profile = profiles[id];
	const comparison = profile.layout === 'single', configurable = profile.layout === 'configurable';
	const app = next(fiber?.id, 'app'), kv = comparison && app?.settings.linkStore === 'DynamoDB';
	const db = next(app?.id, kv ? 'dynamo' : 'db'), redis = next(app?.id, 'cache');
	if (!fiber || !app || !db) return invalid('Connect Public fiber to Node.js and Node.js to the selected link store.');
	const cache = configurable && app.settings.linkCache === 'Redis first';
	if (cache && !redis) return invalid('Connect Redis to the Node.js query output.');
	const layout = preset(kv?'Key-value':'Indexed SQL');
	layout.secondary = true;
	const installed = board.nodes.filter(n=>n.tool==='db');
	const servers = installed.filter(n=>board.links.some(([a,b])=>a===app.id && b===n.id)).map(n=>n.id).sort();
	if(!comparison && installed.length>4) return invalid('The storage rack holds up to four servers.');
	layout.partitionCount = comparison ? 1 : servers.length;
	layout.buckets = configurable && app.settings.buckets === '4' ? 4 : 1;
	layout.capacity = configurable && app.settings.diskPlan === 'Expanded' ? 'Expanded' : 'Standard';
	const run = new LinkExchange(profile.wave, layout, undefined, comparison, seed, {
		...profile.demand, cacheSeconds: Number(redis?.settings.ttl ?? 8),
		servers: comparison ? undefined : servers, client: fiber.id, app: app.id, store: db.id, cache: cache ? redis?.id : undefined,
	});
	const cost = installed.length*12 + (layout.capacity==='Expanded'?8:0) + (cache ? 5 : 0);
	const loads = run.loads.slice(0, layout.partitionCount);
	const lanes = new Map((comparison?[db.id]:servers).map((name,i)=>[name,i]));
	return { interval, duration, pace: 1, model: {
		planned: profile.planned,
		advanceTo: ms => run.advanceTo(ms),
		floor: () => ({ board, traffic: run.traffic, flow: run.flow, replyFlow: run.replyFlow,
			queue: node => lanes.has(node.id) ? run.queue(lanes.get(node.id)!) : 0, condition: () => '',
			cache: key => key === redis?.id ? run.meter.read(Math.floor(run.time)) : undefined }),
		metrics: (): Record<string, number> => {
			const data = run.snapshot();
			if (comparison) return { [prompt]: run.publishStats.prompt, [visible]: run.publishStats.visible,
				[redirects]: data.redirects ?? 0, [writes]: data.writes ?? 0, [pages]: data.pages ?? 0 };
			return { [redirects]: data.redirects ?? 0, [writes]: data.writes ?? 0, [pages]: data.pages ?? 0,
				[rent]: cost, 'Peak shard queue': Math.max(...loads.map(l => l.peak)), 'Redis hits': run.hits, 'Stale redirects': run.staleRedirects, 'Stale creator pages': data.stalePages };
		},
		evidence: () => comparison ? [
			...run.indexProbeEvidence(),
			{ title: 'Last replies', columns: ['Request', 'Key', 'Time (ms)'],
				rows: Object.values(run.snapshot().last).map(t => [t.operation, t.input, String(t.latency)]) },
		] : [
			{ title: 'Work by shard', columns: ['Server', 'Links', 'Reads', 'Writes', 'Work units', 'Peak queue'],
				rows: loads.map((l,i) => [servers[i],run.records(i),l.reads,l.writes,l.work,l.peak].map(String)) },
			{ title: 'Last replies', columns: ['Request', 'Key', 'Shards', 'Rows', 'Time'],
				rows: Object.values(run.snapshot().last).map(t => [t.operation, t.input, t.partitions.map(i=>servers[i]).join(', ') || 'Redis', String(t.rows), t.latency + ' ms']) },
		],
	} };
}
