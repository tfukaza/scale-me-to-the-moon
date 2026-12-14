import { LinkExchange, preset, waveSeconds } from '../factory/link-exchange';
import type { Mission } from './runtime';
import type { Installation } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';
import { advanced } from './links-design';

type Goal = Omit<Mission, 'tier' | 'start' | 'dials'>;
const redirects = 'Timely redirects (%)', writes = 'Timely publishes (%)', pages = 'Timely creator pages (%)', rent = 'Storage lease ($/hr)';
const spec = (id: string, title: string, budget: number, wave: number): Goal => ({
	id, title, objective: 'Deliver at least 95% of ' + (wave ? 'redirects, publishes and creator pages' : 'redirects and publishes') +
		' each correctly within 200 ms. Keep storage at $' + budget + '/hr or less.',
	stack: ['Node.js', 'PostgreSQL', ...(advanced(id) ? ['Redis'] : [])],
	targets: [...[redirects, writes, ...(wave ? [pages] : [])].map(metric => ({ metric, threshold: 95 })),
		{ metric: rent, threshold: budget, maximum: true }],
	observations: ['Peak shard queue', ...(advanced(id) ? ['Redis hits', 'Stale redirects'] : []), ...(wave ? ['Stale creator pages'] : [])],
});
export const goals: readonly Goal[] = [
	spec('follow-link', 'Follow the link', 12, 0), spec('split-links', 'More links than one server can handle', 15, 0),
	spec('creator-links', 'My links', 18, 1), spec('big-publisher', 'One enormous publisher', 26, 2),
	spec('hot-link', 'One link goes viral', 23, 2),
];
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const interval = 100, duration = waveSeconds * 1000;
	const invalid = (reason: string) => ({ interval, duration, model: missingPath(reason) });
	const fiber = board.nodes.find(n => n.tool === 'fiber');
	const next = (source: string | undefined, tool: string) => board.nodes.find(n =>
		n.tool === tool && board.links.some(([a,b]) => a === source && b === n.id));
	const app = next(fiber?.id, 'app'), db = next(app?.id, 'db'), redis = next(app?.id, 'cache');
	if (!fiber || !app || !db) return invalid('Connect Public fiber to Node.js and Node.js to PostgreSQL.');
	const junior = advanced(id), cache = junior && app.settings.linkCache === 'Redis first';
	if (cache && !redis) return invalid('Connect Redis to the Node.js query output.');
	const layout = preset('Indexed SQL');
	layout.group = !junior && db.settings.linkGroup === 'Creator' ? 'Creator' : 'Short code';
	layout.secondary = junior || db.settings.secondary === 'Enabled';
	layout.partitionCount = junior || db.settings.linkShards === '4' ? 4 : 1;
	layout.buckets = junior && db.settings.buckets === '4' ? 4 : 1;
	layout.capacity = junior && db.settings.diskPlan === 'Expanded' ? 'Expanded' : 'Standard';
	const extraWrites = id === 'split-links' || id === 'creator-links' ? 1 : 0;
	const repeatCount = id === 'hot-link' ? 8 : 0;
	const bursts = extraWrites || repeatCount ? [1,2,6,7,11,12] : [];
	const correction = repeatCount ? { at: 1900, code: 'k7x', destination: '/concert/live' } : undefined;
	const planned = bursts.length ? [1,6,11].map(t => ({ at: t, label: repeatCount ? 'k7x shared' : 'Publishing rush' }))
		: [{ at: 0, label: junior ? 'Launch Desk publishes' : 'First redirects' }];
	if (correction) planned.splice(1, 0, { at: correction.at / 1000, label: 'Destination edited' });
	const run = new LinkExchange(junior ? 2 : id === 'creator-links' ? 1 : 0, layout, undefined, false, seed, {
		bursts, extraWrites, repeatCount, repeatedCode: 'k7x', correction, cacheSeconds: Number(redis?.settings.ttl ?? 8),
		client: fiber.id, app: app.id, store: db.id, cache: cache ? redis?.id : undefined,
	});
	const cost = run.cost + layout.partitionCount - 1 + (cache ? 5 : 0);
	const loads = run.loads.slice(0, layout.partitionCount);
	const depth = () => loads.reduce((sum, _, i) => sum + run.queue(i), 0);
	return { interval, duration, pace: 1, model: {
		planned,
		advanceTo: ms => run.advanceTo(ms),
		floor: () => ({ board, traffic: run.traffic, flow: run.flow, replyFlow: run.replyFlow,
			queue: node => node.id === db.id ? depth() : 0, condition: () => '',
			cache: key => key === redis?.id ? run.meter.read(Math.floor(run.time)) : undefined }),
		metrics: () => {
			const data = run.snapshot();
			return { [redirects]: data.redirects ?? 0, [writes]: data.writes ?? 0, [pages]: data.pages ?? 0,
				[rent]: cost, 'Peak shard queue': Math.max(...loads.map(l => l.peak)), 'Redis hits': run.hits, 'Stale redirects': run.staleRedirects, 'Stale creator pages': data.stalePages };
		},
		evidence: () => [
			{ title: 'Work by shard', columns: ['Shard', 'Reads', 'Writes', 'Work units', 'Peak queue'],
				rows: loads.map((l,i) => [i,l.reads,l.writes,l.work,l.peak].map(String)) },
			{ title: 'Last replies', columns: ['Request', 'Key', 'Shards', 'Rows', 'Time'],
				rows: Object.values(run.snapshot().last).map(t => [t.operation, t.input, t.partitions.join(', ') || 'Redis', String(t.rows), t.latency + ' ms']) },
		],
	} };
}
