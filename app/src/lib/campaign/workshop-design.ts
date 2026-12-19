import { dataDesigns } from './data-designs';
import { recipes } from './catalog';
import {
	ranks,
	queueSettings,
	setting,
	type Tool
} from './equipment';
import { accessRuleLabels } from '../factory/access-scenarios';
import { databaseScenarios } from '../factory/field-db/scenarios';
import type { Dial, Tier } from './runtime';
import type { Experiment } from './experiment';
import { defaultPoolWaitMs } from '../factory/connection-pool';
import { type CacheWrites } from '../factory/topology';

import {recipeById,policyKey,recipeControl} from './recipe-control';export {recipeControl};
/** PgBouncer's query_wait_timeout: its real 120 s default first, then the short limits apps often set. */
const poolWaitTimes = [120000, 350, defaultPoolWaitMs] as const;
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
function owner(recipe: Experiment): Tool {
	if (recipe.receiver) return recipe.receiver;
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
