import { LinkExchange, preset, waveSeconds } from '../factory/link-exchange';
import type { Mission } from './runtime';
import type { Installation } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';
import { advanced } from './links-design';

type Goal = Omit<Mission, 'tier' | 'start' | 'dials'>;
const redirects = 'Timely redirects (%)', writes = 'Timely publishes (%)', pages = 'Timely creator pages (%)', rent = 'Storage lease ($/hr)';
const prompt = 'Publishes within 60 ms (%)', visible = 'Visible at confirmation (%)';
const spec = (id: string, title: string, budget: number): Goal => {
	const junior = advanced(id), sharding = id === 'split-links', fast = id === 'follow-link';
	const targets = [redirects, fast ? prompt : writes];
	if (!fast) targets.push(pages);
	return {
		id, title, gradingVersion: junior || sharding ? 4 : 3, measurementVersion: junior || sharding ? 4 : 3,
		objective: fast
			? 'Confirm 95% of publishes within 60 ms and redirect 95% of visitors correctly within 200 ms.'
			: 'Deliver at least 95% of redirects, publishes and creator pages each correctly within 200 ms. ' +
				(id === 'creator-links' ? 'Every link must appear on the dashboard at confirmation.' : 'Keep storage at $' + budget + '/hr or less.'),
		stack: ['Node.js', 'PostgreSQL', ...(junior ? ['Redis'] : sharding ? [] : ['DynamoDB'])],
		targets: [...targets.map(metric => ({ metric, threshold: 95 })),
			...(id === 'creator-links' ? [{ metric: visible, threshold: 100 }] : []),
			...(junior || sharding ? [{ metric: rent, threshold: budget, maximum: true }] : [])],
		observations: junior ? ['Peak shard queue', 'Redis hits', 'Stale redirects', 'Stale creator pages']
			: sharding ? ['Peak shard queue'] : [fast ? visible : prompt],
	};
};
export const goals: readonly Goal[] = [
	spec('follow-link', 'Printing tickets', 15), spec('creator-links', 'Where is my link?', 15),
	spec('split-links', 'The festival rush', 48), spec('big-publisher', 'One enormous publisher', 56),
	spec('hot-link', 'One link goes viral', 53),
];
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const interval = 100, duration = waveSeconds * 1000;
	const invalid = (reason: string) => ({ interval, duration, model: missingPath(reason) });
	const fiber = board.nodes.find(n => n.tool === 'fiber');
	const next = (source: string | undefined, tool: string) => board.nodes.find(n =>
		n.tool === tool && board.links.some(([a,b]) => a === source && b === n.id));
	const comparison = id === 'follow-link' || id === 'creator-links';
	const app = next(fiber?.id, 'app'), kv = comparison && app?.settings.linkStore === 'DynamoDB';
	const db = next(app?.id, kv ? 'dynamo' : 'db'), redis = next(app?.id, 'cache');
	if (!fiber || !app || !db) return invalid('Connect Public fiber to Node.js and Node.js to the selected link store.');
	const junior = advanced(id), cache = junior && app.settings.linkCache === 'Redis first';
	if (cache && !redis) return invalid('Connect Redis to the Node.js query output.');
	const layout = preset(kv?'Key-value':'Indexed SQL');
	layout.secondary = true;
	const installed = board.nodes.filter(n=>n.tool==='db');
	const servers = installed.filter(n=>board.links.some(([a,b])=>a===app.id && b===n.id)).map(n=>n.id).sort();
	if(!comparison && (installed.length>4 || (junior && servers.length!==4))) return invalid('Use four connected PostgreSQL servers.');
	layout.partitionCount = comparison ? 1 : servers.length;
	layout.buckets = junior && app.settings.buckets === '4' ? 4 : 1;
	layout.capacity = junior && app.settings.diskPlan === 'Expanded' ? 'Expanded' : 'Standard';
	const extraWrites = id === 'split-links' ? 1 : 0;
	const repeatCount = id === 'hot-link' ? 8 : 0;
	const bursts = extraWrites ? [1,6,11] : repeatCount ? [1,2,6,7,11,12] : [];
	const correction = repeatCount ? { at: 1900, code: 'k7x', destination: '/concert/live' } : undefined;
	const planned = bursts.length ? [1,6,11].map(t => ({ at: t, label: repeatCount ? 'k7x shared' : 'Publishing rush' }))
		: [{ at: 0, label: junior ? 'Launch Desk publishes' : 'First redirects' }];
	if (correction) planned.splice(1, 0, { at: correction.at / 1000, label: 'Destination edited' });
	const run = new LinkExchange(junior ? 2 : 1, layout, undefined, comparison, seed, {
		burstDurationMs: extraWrites ? 500 : undefined,
		publishDeadlineMs: comparison ? 60 : undefined, checkCreatorVisibility: comparison,
		bursts, extraWrites, repeatCount, repeatedCode: 'k7x', correction, cacheSeconds: Number(redis?.settings.ttl ?? 8),
		servers: comparison ? undefined : servers, client: fiber.id, app: app.id, store: db.id, cache: cache ? redis?.id : undefined,
	});
	const cost = installed.length*12 + (layout.capacity==='Expanded'?8:0) + (cache ? 5 : 0);
	const loads = run.loads.slice(0, layout.partitionCount);
	const lanes = new Map((comparison?[db.id]:servers).map((name,i)=>[name,i]));
	return { interval, duration, pace: 1, model: {
		planned,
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
