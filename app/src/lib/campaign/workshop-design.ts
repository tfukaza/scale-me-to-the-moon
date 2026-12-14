import { platformGoals,platformReference } from './platform-design';
import { aiGoals, aiById, reference } from './ai-design';
import { dataDesigns, designFor } from './data-designs';
import { recipes } from './catalog';
import { chapters, type Chapter } from './chapters';
import {
	attach,
	install,
	makeInstallation,
	ranks,
	queueSettings,
	setting,
	type Tool,
	type Installation,
	type Installed,
} from './equipment';
import { accessRuleLabels } from '../factory/access-scenarios';
import { databaseScenarios } from '../factory/field-db/scenarios';
import type { Dial, Settings, Tier } from './runtime';
import type { Experiment } from './experiment';
import { defaultPoolWaitMs } from '../factory/connection-pool';
import { videoStarter } from './video-designs';
import { renderStarter } from './render-designs';
import { fiberMount, type CacheWrites } from '../factory/topology';

import {recipeById,policyKey,recipeControl} from './recipe-control';export {recipeById,policyKey,recipeControl};
/** PgBouncer's query_wait_timeout: its real 120 s default first, then the short limits apps often set. */
export const poolWaitTimes = [120000, 350, defaultPoolWaitMs] as const;
export const evictionEntries = (level: number) => level + 1;
const domainTools: Partial<Record<Extract<Experiment['model'], string>, Tool>> = {
	guestbook: 'app',
	publishing: 'db',
	eviction: 'cache',
	pool: 'pool',
	scale: 'app',
	growth: 'app',
	drain: 'app',
	replication: 'db',
	edgeRouting: 'gateway',
	gateway: 'gateway',
	access: 'app',
	field: 'db',
	city: 'index',
	queue: 'queue',
	render: 'encode',
	privateRender: 'encode',
	activity: 'log',
	cluster: 'cluster',
	reporting: 'report',
	blogSchema: 'db',
	httpIngress: 'gateway',
	burst: 'app',
	links: 'db',
	network: 'router',
	telemetry: 'collector',
	partitioning: 'log',
	staticAssets: 'cdn',
	loadBalancer: 'gateway',
};
export function owner(recipe: Experiment): Tool {
	if (recipe.id === 'last-seat-owner' || recipe.id === 'last-seat-expiry') return 'mysql';
	if (recipe.id === 'chat-reconnect') return 'app';
	if (recipe.id === 'late-audit') return 'log';
	return typeof recipe.model === 'string' ? (domainTools[recipe.model] ?? 'app') : 'app';
}
const controls = new Map<Tool, Map<string, Dial>>();
const firstRank = new Map<string, Tier>();
function add(tool: Tool, dial: Dial, tier: Tier = 'New Grad') {
	const id = tool + '.' + dial.key;
	if (!firstRank.has(id) || ranks.indexOf(tier) < ranks.indexOf(firstRank.get(id)!)) firstRank.set(id, tier);
	const group = controls.get(tool) ?? new Map<string, Dial>();
	const previous = group.get(dial.key);
	group.set(dial.key, previous ? { ...previous, choices: [...new Set([...previous.choices, ...dial.choices])] } : dial);
	controls.set(tool, group);
}
const skipModel = new Set(['publishing', 'render', 'privateRender', 'field', 'access', 'eviction', 'guestbook']);
export const capacityField = '$level';
for (const recipe of recipes) {
	if (recipe.id === 'remote-commit' || (typeof recipe.model === 'string' && skipModel.has(recipe.model))) continue;
	if (
		[
			'location-index',
			'search-index',
			'chat-reconnect',
			'priority-fairness',
			'idempotent-writes',
			'late-audit',
		].includes(recipe.id)
	)
		continue;
	for (const dial of recipe.dials.filter((d) => !(recipe.model === 'growth' && d.key === 'ingress')))
		add(recipe.model === 'staticAssets' && dial.key === 'publish' ? 'app' : recipe.model==='uploadIntake' && ['poll','backoff'].includes(dial.key) ? 'fiber' : owner(recipe), { ...dial, key: policyKey(recipe, dial), when: undefined }, recipe.tier);
}
for (const tool of ['fiber', 'router', 'gateway', 'app', 'db', 'replica', 'cache', 'pool'] as const)
	add(tool, setting('site', 'Serving site', ['Site A', 'Site B']));
for (const [id, tool, keys] of [
	['network-bandwidth', 'fiber', ['bandwidth']],
	['send-buffer', 'fiber', ['buffer']],
] as const) {
	const recipe = recipeById.get(id)!;
	for (const dial of recipe.dials)
		if ((keys as readonly string[]).includes(dial.key))
			add(tool, { ...dial, key: policyKey(recipe, dial), when: undefined }, 'Junior');
}

add('app', setting('workflow', 'Workflow', ['Parallel', 'One at a time', 'Celery chain']));
add('app', setting('groupBy', 'Message group', ['Job ID', 'One group', 'Order ID']));
add('app', setting('tracking', 'Order progress', ['Memory', 'PostgreSQL']));
add('app', setting('queue', 'Service queue', ['Independent servers', 'One queue', 'Per auction', 'Per bidder']), 'Junior');
add('app', setting('marketRoutes', 'Public HTTP routes', ['All handlers', 'Catalog and listings']));
add('db', setting('ownershipCheck', 'Evaluate listing ownership', ['At admission', 'At commit']));
// Render farm lanes: a queue takes every job or one lane, and a render node checks one lane's queue first.
add('queue', setting('lane', 'Takes', ['All jobs', 'Final renders', 'Preview renders'],
	'A queue that takes one lane holds only those jobs. Node.js sends each job to the first queue cabled to it that takes it.'), 'Junior');
add('render', setting('first', 'Checks first', ['Final queue', 'Preview queue'],
	'When a render node is free, it takes the next job from this queue. Only when that queue is empty does it take a job from another queue cabled to it.'), 'Junior');
add('queue', setting('retrySpacing', 'Retry delay (s)', ['0', '2', '4']), 'Junior');
add('gateway', setting('probe', 'Health probe interval (s)', ['0', '1', '2', '4']));
add('gateway', setting('misses', 'Failed probes before removal', ['1', '2', '3']));
add('gateway', setting('successes', 'Healthy probes before rejoin', ['1', '2', '3']));
add('replica', setting('promotion', 'Writer loss', ['Keep read-only', 'Promote replica']));
add('db', setting('commit', 'Write acknowledgement', ['Acknowledge locally', 'Wait for replica']));
for (const dial of queueSettings) add('queue', dial);
// Engine-level connection limits: PgBouncer's server pool and PostgreSQL's max_connections.
// The first choice is each product's real default.
add('pool', setting('connections', 'Server connections', ['20', '10', '5', '40'],
	'Connections PgBouncer keeps open to the database. Every client query shares one of these.'));
for (const store of ['db', 'mysql'] as const)
	add(store, setting('maxConnections', 'Max connections', ['100', '30', '200'],
		'Open connections the database accepts before it refuses new ones. Each busy one costs every query a little.'), 'Junior');
add('pool', {
	...setting('waitTimeout', 'Wait timeout', poolWaitTimes.map(String), 'Callers give up after waiting this long for a connection.'),
	choiceLabels: Object.fromEntries(poolWaitTimes.map(ms => [ms, ms >= 1000 ? ms / 1000 + ' s' : ms + ' ms'])),
});
for (const tool of ['index', 'worker'] as const)
	add(tool, setting('resume', 'Subscription start', ['Latest offset', 'Committed offset']));
add('worker', setting('group', 'Consumer group', ['Live', 'Audit']));
add('index', setting('duplicate', 'Repeated version', ['Index again', 'Ignore indexed version']));
add('cache', setting('ttl', 'Cache lifetime (s)', ['8', '4', '2', '1', '0.5']));
add('cache', setting('eviction', 'Eviction', ['First in, first out', 'Least recently used']));
// Engine-level cache write policies (factory/topology CacheWrites). The first choice is what an app does
// unless its code changes Redis on edit: nothing, so copies live out their TTL.
export const cacheWriteChoices = {
	'Leave copy (write-around)': 'around',
	'Delete copy (invalidate)': 'invalidate',
	'Update copy (write-through)': 'through',
	'Redis first (write-behind)': 'behind',
} as const satisfies Record<string, CacheWrites>;
add('cache', setting('writes', 'On edit', Object.keys(cacheWriteChoices),
	'What happens to the cached copy when a record is edited. Write-behind needs a cable from Redis to PostgreSQL.'));
add('cache', setting('flush', 'Write-behind flush (s)', ['1', '5'],
	'How often Redis writes the edits it is holding to PostgreSQL. Edits not yet written are lost if Redis goes down.'), 'Junior');
add('app', setting('endpoint', 'HTTP endpoint', ['/api/feed', '/api/search']));
add('app', setting('destination', 'Storage binding', ['Database server', 'Embedded SQLite']));
add('app', setting('author', 'Author reread', ['Primary', 'Shared read path']));
for (const key of ['read', 'write'])
	add('app', setting(key, key === 'read' ? 'Read permission' : 'Write permission', Object.values(accessRuleLabels)));
add('app', setting('cacheOrder', 'Authorization', ['Before cache lookup', 'On cache miss']));
for (const slot of databaseScenarios.flatMap((s) => s.slots))
	for (const store of ['db', 'mysql'] as const)
		add(
			store,
			setting(
				slot.id,
				slot.label,
				slot.options.map((o) => o[1]),
			),
		);
for (const store of ['db', 'mysql'] as const)
	add(store, setting('dedup', 'Repeated write', ['Apply again', 'Reuse receipt']));
add('queue', setting('buffer', 'Receipt buffer capacity', ['160', '80', '320']), 'Staff');
for (const tool of ['db', 'dynamo'] as const) {
	for (const d of [
		setting('linkGroup', 'Link partition key', ['Short code', 'Creator']),
		setting('linkOrder', 'Link ordering', ['Creation time', 'Short code']),
		setting('secondary', 'Secondary index', ['Disabled', 'Enabled']),
		setting('buckets', 'Partition buckets', ['1', '4']),
	])
		add(tool, d, 'New Grad');
}
add('log', setting('storage', 'History retention', ['8 seconds', '20 seconds']));
for (const design of dataDesigns)
	for (const tool of Object.keys(design.controls) as Tool[])
		for (const dial of design.controls[tool] ?? []) add(tool, dial);
export const policiesFor = (tool: Tool, tier: Tier = 'Staff') =>
	[...(controls.get(tool)?.values() ?? [])].filter(
		(d) => ranks.indexOf(firstRank.get(tool + '.' + d.key)!) <= ranks.indexOf(tier),
	);

export function receiverSettings(recipe: Experiment, receiver: Installed): Settings {
	const settings = { ...recipe.configuration };
	if (recipe.id === 'last-seat-owner') settings.wave = '0';
	for (const dial of recipe.dials) settings[dial.key] = receiver.settings[policyKey(recipe, dial)] ?? dial.choices[0];
	if (recipe.model === 'access' || recipe.model === 'field') {
		const dials = policiesFor(receiver.tool);
		for (const dial of dials)
			if (!dial.key.includes('/')) settings[dial.key] = receiver.settings[dial.key] ?? dial.choices[0];
	}
	return settings;
}
type Layout = readonly (readonly Tool[])[];
const layouts: Record<string, Layout> = {
 ...Object.fromEntries(aiGoals.map(g=>[g.chapter,g.design.layout])),
	byline: [['fiber', 'gateway', 'app', 'db']],
	'blog-data': [['fiber', 'gateway', 'app', 'db']],
	'public-market': [['fiber', 'gateway', 'app', 'db']],
	// Fans start on the origin. The player adds Cloudflare in the first goal.
	'edge-cdn': [['fiber', 'app']],
	'upload-intake': [['fiber', 'app', 'queue', 'worker'], ['app', 'worker']],
	'worker-recovery': [['fiber', 'app', 'queue', 'worker', 'db']],
	'request-path': [['fiber', 'app']],
	// One RabbitMQ feeds three render nodes, which store finished frames in S3. The player splits the lanes.
	'render-farm': [['fiber', 'app', 'queue', 'render']],
	'auction-practice': [['fiber', 'gateway', 'app', 'db']],
	'auction-night': [['fiber', 'gateway', 'app', 'db']],
	'app-outages': [['fiber', 'gateway', 'app', 'db']],
	relay: [['fiber', 'gateway', 'app', 'db']],
	archive: [['fiber', 'gateway', 'app', 'db']],
	'link-exchange': [['fiber', 'app', 'dynamo']],
	clickstream: [['fiber', 'app', 'queue', 'worker', 'report']],
	guestbook: [['fiber', 'app', 'db']],
	catalog: [['fiber', 'app', 'db']],
	blog: [['fiber', 'app', 'db']],
	launch: [['fiber', 'gateway', 'app', 'db']],
	'midnight-drop': [['fiber', 'gateway', 'app', 'db']],
	'on-call': [['fiber', 'gateway', 'app', 'pool', 'db']],
	premiere: [['fiber', 'queue', 'encode']],
	fulfillment: [['fiber', 'app', 'queue', 'worker']],
	dispatch: [['fiber', 'queue', 'worker']],
	receipts: [['fiber', 'app', 'queue', 'worker', 'db']],
	night: [['fiber', 'gateway', 'app', 'db']],
	seats: [['fiber', 'app', 'mysql']],
	chat: [
		['fiber', 'app', 'db'],
		['app', 'log'],
	],
	indexes: [['fiber', 'app', 'log', 'index']],
	availability: [['fiber', 'gateway', 'app', 'db']],
	// A capstone starts from a near-blank floor: the player designs the rest.
	'video-site': [['fiber', 'app']],
};
/**
 * Lumen starts with a working cache and pool. Direct entry to the morning rush
 * uses the smaller app pair and larger database from the midnight experiment.
 */
function midnightDropStarter(board: Installation, first: ReadonlyMap<Tool, Installed>, workload: string) {
	const gateway = first.get('gateway')!, app = first.get('app')!, db = first.get('db')!;
	const second = install(board, 'app', 480, 370);
	attach(board, gateway, second);
	for (const node of [app, second]) node.level = 2;
	db.level = 2;
	db.settings.maxConnections = '30';
	const redis = install(board, 'cache', 296, 530);
	for (const node of [app, second]) {
		attach(board, node, redis);
		if (workload === 'doorbusters') node.level = 1;
	}
	if (workload === 'wide-surge') db.level = 1;
	const pool = install(board, 'pool', 664, 370);
	pool.settings.connections = '10';
	board.links = board.links.filter(([from, to]) => !(from === app.id && to === db.id));
	for (const node of [app, second]) attach(board, node, pool);
	attach(board, pool, db);
}
/**
 * Pulse Fitness runs Node.js behind NGINX, sharing PostgreSQL 2× through PgBouncer. The Saturday sale adds two apps for the bigger crowd.
 */
function onCallStarter(board: Installation, first: ReadonlyMap<Tool, Installed>, workload: string) {
	const gateway = first.get('gateway')!, pool = first.get('pool')!, db = first.get('db')!;
	const apps = workload === 'oncall-sale' ? [[480, 370], [296, 370]] : [];
	for (const [x, y] of apps) {
		const app = install(board, 'app', x, y);
		attach(board, gateway, app);
		attach(board, app, pool);
	}
	pool.settings.connections = '10';
	db.level = 2;
}
/** Prepared installations remain available to lessons and isolated experiments. */
export function constructionStart(chapter: Chapter, id: string) {
	const board = starterInstallation(chapter, id);
	if (!buildFromScratch(chapter) || chapter.id === 'growing-pains') return board;
	board.nodes = board.nodes.filter((n) => n.tool === 'fiber');
	board.links = [];
	return board;
}
export function buildFromScratch(chapter: Chapter) {
	return (
		chapter.tier === 'Junior' &&
		chapters.some((c) => c.id === chapter.id && c.type === 'Campaign' && !c.hidden)
	);
}
export function starterInstallation(chapter: Chapter, workload: string): Installation {
	const design = designFor.get(workload);
	if (design) return design.starter(workload);
	const board = makeInstallation();
	const recipe = recipeById.get(workload);
	const endpoint = recipe ? owner(recipe) : 'app';
	const layout =
		(workload === 'edge-ticket' || workload === 'edge-cdn' ? [['fiber', 'cdn', 'app']] as Tool[][] : undefined) ??
		layouts[workload === 'dead-letters' ? 'worker-recovery' : chapter.id] ??
		(['db', 'replica', 'app', 'gateway', 'router'].includes(endpoint)
			? [['fiber', 'gateway', 'app', 'db']]
			: [['fiber', 'app', endpoint]]);
	const first = new Map<Tool, Installed>();
	for (const chain of layout) {
		let previous: Installed | undefined;
		for (const tool of chain) {
			let node = first.get(tool);
			if (!node) {
				const i = first.size;
				node = install(
					board,
					tool,
					// The Earth tether hooks over the deck's west edge, so the fiber sits on that edge.
					tool === 'fiber' ? fiberMount.x : 112 + Math.min(i, 3) * 184,
					i > 3 ? 370 : 210,
					tool === 'fiber' ? 'clients' : undefined,
				);
				first.set(tool, node);
			}
			if (previous && previous !== node) attach(board, previous, node);
			previous = node;
		}
	}
	if (chapter.id === 'edge-cdn' && workload !== 'edge-opening') {
		first.get('cdn')!.settings[recipeControl(workload, 'assets')] = 'CDN';
		if (workload === 'edge-cdn') first.get('app')!.settings[recipeControl(workload, 'publish')] = 'Overwrite and purge';
	}
	if (chapter.id === 'night' && workload !== 'api-gateway') {
		const gateway = first.get('gateway')!;
		const search = install(board, 'app', 300, 420);
		search.settings.endpoint = '/api/search';
		attach(board, gateway, search);
		gateway.settings[recipeControl('api-gateway', 'route')] = 'Match endpoint';
		if (workload === 'ingress-rate-limit') {
			Object.assign(first.get('app')!.settings, { read: 'Report worker for this resource', write: 'Listing owner' });
		}
	}
	if (workload === 'cache-eviction') attach(board, first.get('app')!, install(board, 'cache', 300, 370));
	if (chapter.id === 'fulfillment') {
		const broker = first.get('queue')!;
		if (workload === 'keyed-order') {
			broker.label = 'Grouped FIFO';
			broker.art = 'log';
		}
		attach(board, broker, install(board, 'worker', 664, 370));
	}
	if (chapter.id === 'dispatch' || workload === 'idempotent-writes') {
		const worker = install(board, 'worker', 460, 365);
		attach(board, first.get('queue')!, worker);
		if (chapter.id === 'receipts') attach(board, worker, first.get('db')!);
	}
	if (chapter.id === 'chat') attach(board, first.get('log')!, install(board, 'worker', 640, 365));
	if (chapter.id === 'render-farm') {
		// A column of three render nodes beside the queue, each storing its frames in S3 at the far edge.
		const queue = first.get('queue')!, top = first.get('render')!;
		const store = install(board, 'object', top.x + 184, 370);
		attach(board, top, store);
		for (const y of [370, 530]) {
			const node = install(board, 'render', top.x, y);
			attach(board, queue, node);
			attach(board, node, store);
		}
	}
	if (chapter.id === 'catalog' || chapter.id === 'blog') first.get('app')!.level = 2;
	// The flash sale starts from the launch answer: PostgreSQL at 2×.
	if (workload === 'connection-pool') first.get('db')!.level = 2;
	if (chapter.id === 'availability') first.get('db')!.level = 2;
	if (chapter.id === 'midnight-drop') midnightDropStarter(board, first, workload);
	if (chapter.id === 'on-call') onCallStarter(board, first, workload);
	if (chapter.id === 'blog-data' || chapter.id === 'byline') {
		const index = recipeControl('blog-schema-design', 'index');
		first.get('db')!.settings[index] = workload === 'blog-schema-design' || chapter.id === 'byline' ? 'No author index' : 'Index newest posts by author';
		first.get('db')!.settings[recipeControl('blog-schema-design', 'layout')] =
			workload === 'blog-author-rename' ? 'Copy author name' : 'PostgreSQL tables';
	}
	if (chapter.id === 'request-path') {
		const fiber = first.get('fiber')!, app = first.get('app')!;
		fiber.settings[recipeControl('send-buffer', 'buffer')] = workload === 'packet-budget' ? '16' : '4';
		app.settings[recipeControl('server-queue', 'depth')] = '16';
		if (workload !== 'network-bandwidth') {
			fiber.settings[recipeControl('network-bandwidth', 'bandwidth')] = '128';
			app.settings[recipeControl('cpu-contention', 'threads')] = '16';
		}
	}
	if (workload === 'survivor-capacity') {
		const primary = first.get('db')!;
		// The load test in the goal's opening already sized PostgreSQL for the sale.
		primary.level = 2;
		const spare = install(board, 'app', 480, 370);
		attach(board, first.get('gateway')!, spare);
		attach(board, spare, primary);
	}
	if (chapter.id === 'upload-intake') {
		if(workload!=='buffer-admission') first.get('app')!.settings[recipeControl('buffer-admission','mode')]='Buffered';
		first.get('queue')!.settings.capacity = '6';
		first.get('worker')!.level = 2;
	}
	if (chapter.id === 'public-market') {
		attach(board, first.get('fiber')!, first.get('app')!);
		if (workload === 'market-day-policy') first.get('app')!.settings.marketRoutes = 'Catalog and listings';
	}
	if (workload === 'auction-night-queue' || workload === 'auction-night-closing') first.get('db')!.settings.check = 'Database commit';
	if (workload === 'auction-night-closing') first.get('app')!.settings.queue = 'Per auction';
	if (workload === 'dead-letters') {
		first.get('queue')!.settings.ack = 'After commit';
		first.get('db')!.settings.dedup = 'Reuse receipt';
	}
	if (chapter.id === 'worker-recovery' || workload === 'dead-letters') {
		first.get('queue')!.settings.deliveries = '3';
		first.get('worker')!.level = 2;
	}
	// A capstone act starts from the reference answers to the acts before it.
	const ai = aiById.get(workload);
	if (ai?.design.kind === 'search') {
		first.get('cache')!.settings.ttl = '1';
		first.get('app')!.settings.cacheOrder = 'On cache miss';
	}
	if (ai?.design.kind === 'platform') {
 first.get('app')!.settings.workflow='One at a time';
 const stage=platformGoals.findIndex(g=>g.id===workload);
 if(stage>0)platformReference(board,stage-1);
 } else if (ai?.stress) reference(board, aiById.get(ai.chapter + '-launch')!);
	if (chapter.id === 'video-site') videoStarter(board, chapter.workloads.indexOf(workload));
	if (chapter.id === 'render-farm') renderStarter(board, chapter.workloads.indexOf(workload));
	return board;
}

export class InstalledGraph {
	private readonly outputs = new Map<string, Installed[]>();
	constructor(readonly board: Installation) {
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		for (const [from, to] of board.links) {
			const target = nodes.get(to);
			if (!target) continue;
			const list = this.outputs.get(from) ?? [];
			list.push(target);
			this.outputs.set(from, list);
		}
	}
	outputsOf(node: Installed): readonly Installed[] {
		return this.outputs.get(node.id) ?? [];
	}
	downstream(node: Installed, tool: Tool) {
		return this.outputs.get(node.id)?.find((n) => n.tool === tool);
	}
	receiver(tool: Tool) {
		return this.reachable().find((node) => node.tool === tool);
	}
	reachable() {
		const pending = this.board.nodes.filter((n) => n.tool === 'fiber');
		const seen = new Set(pending.map((n) => n.id));
		for (let i = 0; i < pending.length; i++) {
			const n = pending[i];

			for (const target of this.outputs.get(n.id) ?? []) {
				if (!seen.has(target.id)) {
					pending.push(target);
					seen.add(target.id);
				}
			}
		}
		return pending;
	}
}
