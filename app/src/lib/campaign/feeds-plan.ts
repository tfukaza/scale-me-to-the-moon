import { FeedService, type FeedLoad } from '../factory/feed-service';
import type { Mission } from './runtime';
import type { Installation, Installed, Tool } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';

const feedDuration = 6000;
const local = Array<number>(8).fill(16);
const loads: Record<string, FeedLoad & { routing: 'combined' | 'independent' }> = {
	'assemble-list': { routing: 'combined', audiences: local, writers: [0, 1, 2], burst: 1 },
	'prepare-list': { routing: 'combined', audiences: local, writers: [0, 1, 2], burst: 8 },
	'delivery-backlog': { routing: 'independent', audiences: [256, 16], writers: [0, 1, 0], burst: 1 },
	'mixed-audience': { routing: 'independent', audiences: [...local, 256], writers: [0, 8, 1], burst: 8, refreshAfter: 900 },
};
const base = { metric: 'Timely current lists (%)', threshold: 95 };
const limit = (metric: string, threshold: number) => ({ metric, threshold, maximum: true });
const stack = ['Node.js', 'PostgreSQL', 'RabbitMQ', 'Celery'];
const observations = [
	'Lookups per visit',
	'Longest visit (ms)',
	'List writes',
	'Outdated lists',
	'Longest update (ms)',
	'Peak queue',
	'Pending updates',
];
const feedObservations = [...observations, 'Database lookups', 'Cache hits', 'Cache misses', 'Missing stories', 'Duplicate IDs'];
export const goals: readonly Omit<Mission, 'tier' | 'start' | 'dials'>[] = [
	{
		id: 'assemble-list',
		title: 'Build my reading list',
		objective: 'Return current lists within 200 ms for 95% of visits. Use at most 10 list writes.',
		targets: [base, limit('List writes', 10)],
		stack,
		observations,
	},
	{
		id: 'prepare-list',
		title: 'Prepare tomorrow’s reading',
		objective: 'Return current lists within 200 ms for 95% of visits. Finish every list update within 500 ms.',
		targets: [base, limit('Longest update (ms)', 500)],
		stack,
		observations,
	},
	{
		id: 'delivery-backlog', gradingVersion: 3, measurementVersion: 3,
		title: 'An impossible delivery queue',
		objective:
			'Return current lists within 200 ms for 95% of visits and finish with no pending updates and at most 10 list writes.',
		targets: [base, limit('List writes', 10), limit('Pending updates', 0)],
		stack: [...stack, 'Redis'],
		observations: feedObservations,
	},
	{
		id: 'mixed-audience', gradingVersion: 3, measurementVersion: 3,
		title: 'A mixed audience',
		objective:
			'Return current lists within 200 ms for 95% of visits. Finish updates within 500 ms and spend at most 40 list writes.',
		targets: [base, limit('Longest update (ms)', 500), limit('List writes', 40)],
		stack: [...stack, 'Redis'],
		observations: feedObservations,
	},
];
export function plan(id: string, board: Installation, seed: number): SimulationPlan {
	const next = (from: Installed | undefined, tool: Tool) =>
		board.nodes.find((n) => n.tool === tool && board.links.some(([a, b]) => a === from?.id && b === n.id));
	const input = board.nodes.find((n) => n.tool === 'fiber'),
		app = next(input, 'app'),
		db = next(app, 'db');
	const queue = next(app, 'queue'),
		worker = next(queue, 'worker');
	const { routing, ...load } = loads[id];
	const independent = routing === 'independent';
	const cache = independent ? next(app, 'cache') : undefined;
	const settings = app?.settings;
	const max = settings?.deliveryMax ?? 'Never';
	const above = settings?.directAbove ?? 'All';
	const threshold = independent ? (max === 'Always' ? Infinity : Number(max) || 0)
		: settings?.feedMode === 'Prepare on publish' ? Infinity : 0;
	const reads = independent ? {
		list: settings?.readList === 'Enabled',
		above: above === 'None' ? Infinity : Number(above) || 0,
	} : undefined;
	const timing = { duration: feedDuration, interval: 50, pace: 0.5 };
	if (!input || !app || !db)
		return { ...timing, model: missingPath('Connect Public fiber to Node.js and Node.js to PostgreSQL.') };
	if (load.audiences.some((count) => count <= threshold) && (!worker || next(worker, 'db') !== db))
		return {
			...timing,
			model: missingPath('Connect Node.js to RabbitMQ, RabbitMQ to Celery and Celery to the same PostgreSQL.'),
		};
	const service = new FeedService(
		board,
		{ input: input.id, app: app.id, db: db.id, queue: queue?.id, worker: worker?.id,
			cache: cache && {id: cache.id, ttl: Number(cache.settings.ttl ?? 8) * 1000,
				invalidate: cache.settings.writes === 'Delete copy (invalidate)'} },
		{ ...load, duration: feedDuration, first: 200, spacing: 1800, visitsAfter: 600, deadline: 200, pageSize: 10 },
		threshold,
		reads,
		seed,
	);
	return { ...timing, model: service };
}
