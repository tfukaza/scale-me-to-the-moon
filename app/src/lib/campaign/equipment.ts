import { fiberLease } from '../factory/public-ingress';
import { stackNames, type StackArt } from '../technologies';
import type { ServiceArt } from '../factory/service-art';
import type { Board, CacheMode, Kind, Machine } from '../factory/topology';
import type { Dial, Settings, Tier } from './runtime';

type Port = 'http' | 'query' | 'job' | 'event' | 'record' | 'replication' | 'result';
interface Equipment {
	name: string;
	kind: Kind;
	art?: ServiceArt;
	tier: Tier;
	price: number;
	inputs: readonly Port[];
	outputs: readonly Port[];
	/** For caches: whether misses are fetched by the cache itself or by the caller. */
	cacheMode?: CacheMode;
}
function device(
	art: StackArt,
	kind: Kind,
	price: number,
	inputs: Port[],
	outputs: Port[],
	tier: Tier = 'New Grad',
): Equipment {
	return { name: stackNames[art], art, kind, tier, price, inputs, outputs };
}
export const equipment = {
	fiber: {
		name: 'Public fiber',
		art: undefined,
		kind: 'client',
		tier: 'New Grad',
		price: 0,
		inputs: [],
		outputs: ['http', 'job', 'event'],
	},
	router: device('frr', 'router', 5, ['http'], ['http']),
	gateway: device('nginx', 'balance', 4, ['http'], ['http']),
	app: device('nodejs', 'app', 8, ['http', 'job'], ['http', 'query', 'event', 'job', 'record']),
	sqlite: device('sqlite', 'primary', 0, ['query'], []),
	db: device('postgresql', 'primary', 12, ['query', 'record'], ['replication']),
	replica: device('postgresql-replica', 'replica', 7, ['replication', 'query'], []),
	// Redis is cache-aside: the app reads Redis, then queries the database itself on a miss.
	cache: { ...device('redis', 'cache', 5, ['query'], ['query']), cacheMode: 'cache-aside' },
	pool: device('pgbouncer', 'balance', 3, ['query'], ['query']),
	queue: device('rabbitmq', 'balance', 0, ['job', 'event'], ['job']),
	encode: device('ffmpeg', 'app', 8, ['job'], ['result']),
	// A render node renders one job at a time per level: a final frame set or a quick preview.
	render: device('blender', 'app', 6, ['job'], ['result'], 'Junior'),
	worker: device('celery', 'app', 5, ['job', 'event'], ['record', 'query', 'result']),
	object: device('s3', 'primary', 3, ['result', 'record'], []),
	log: device('kafka', 'balance', 7, ['event', 'record'], ['event', 'job']),
	index: device('elasticsearch', 'primary', 6, ['event', 'record', 'query'], []),
	mysql: device('mysql', 'primary', 12, ['query', 'record'], ['replication']),
	mongo: device('mongodb', 'primary', 12, ['query', 'record'], []),
	cdn: device('cloudflare', 'cache', 5, ['http'], ['http']),
	firewall: device('nftables', 'router', 4, ['http'], ['http']),
	cassandra: device('cassandra', 'primary', 10, ['record', 'query'], ['replication'], 'Junior'),
	dynamo: device('dynamodb', 'primary', 10, ['query', 'record'], []),
 neo: device('neo4j','primary',10,['query','record'],[],'Junior'),
	report: device('clickhouse', 'report', 8, ['record', 'event', 'query'], [], 'Senior'),
	collector: device('otel', 'counter', 4, ['event'], ['event'], 'Staff'),
	cluster: {
		name: 'Kubernetes',
		art: 'kube-service',
		kind: 'balance',
		tier: 'Staff',
		price: 12,
		inputs: ['http', 'job'],
		outputs: ['http', 'job'],
	},
} satisfies Record<string, Equipment>;
export type Tool = keyof typeof equipment;
export const ranks: Tier[] = ['New Grad', 'Junior', 'Senior', 'Staff'];

export interface Installed extends Machine {
	tool: Tool;
	settings: Settings;
}
export interface Installation extends Board {
	nodes: Installed[];
}
export function makeInstallation(): Installation {
	return { nodes: [], links: [], squareDeck: true, deckLength: 896, authorPrimary: true, replicaShare: 0 };
}
/** How a cache tool fills on a miss, or undefined for tools that are not caches. */
export function cacheModeOf(tool: Tool): CacheMode | undefined {
	const spec: Equipment = equipment[tool];
	return spec.cacheMode;
}
export function install(board: Installation, tool: Tool, x: number, y: number, id?: string): Installed {
	const spec: Equipment = equipment[tool];
	let number = 1;
	while (board.nodes.some((node) => node.id === tool + number)) number++;
	const node: Installed = {
		id: id ?? tool + number,
		tool,
		label: spec.name,
		art: spec.art,
		kind: spec.kind,
		level: 1,
		x,
		y,
		settings: {},
	};
	board.nodes.push(node);
	return node;
}

function portsMatch(from: Tool, to: Tool) {
	const source: Equipment = equipment[from], target: Equipment = equipment[to];
	return source.outputs.some((port) => target.inputs.includes(port));
}
function nextWire(board: Installation) {
	board.nextLink = (board.nextLink ?? 0) + 1;
	return 'wire-' + board.nextLink;
}
export function attach(board: Installation, from: Installed, to: Installed) {
	if (from.id === to.id || !portsMatch(from.tool, to.tool)) return false;
	if (board.links.some(([a, b]) => a === from.id && b === to.id)) return false;
	board.links.push([from.id, to.id, nextWire(board)]);
	return true;
}
// Equipment that passes traffic on. Compute and storage are where a cable ends.

export function lease(board: Installation) {
	const fibers = board.nodes.filter((n) => n.tool === 'fiber').length;
	return (
		board.nodes.reduce((total, node) => total + equipment[node.tool].price * node.level, 0) +
		Math.max(0, fibers - 1) * fiberLease
	);
}

export const setting = (key: string, label: string, choices: string[], help = ''): Dial => ({
	key,
	label,
	choices,
	help,
});
export const queueSettings = [
	setting('discipline', 'Dispatch', ['Arrival order', 'Strict priority', 'Weighted 2:1']),
	setting('preferred', 'Preferred job class', [
		'None',
		'HD',
		'Preview',
		'urgent',
		'routine',
		'reserve',
		'ship',
		'write',
		'upload',
	]),
	setting('ordering', 'Concurrency', ['Parallel', 'FIFO per key', 'One at a time']),
	setting('ack', 'Worker acknowledgement', ['On handoff', 'After commit']),
	setting('deliveries', 'Maximum attempts', ['3', '1', '6']),
	setting('capacity', 'Waiting slots', ['16', '6', '64']),
	setting('overflow', 'When the queue is full', ['Reject new job', 'Retry admission']),
];
