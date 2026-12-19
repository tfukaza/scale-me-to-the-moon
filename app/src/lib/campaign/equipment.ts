import { fiberLease } from '../factory/public-ingress';
import { serviceArt, type ServiceArt } from '../factory/service-art';
import { isStackArt } from '../factory/stack-art';
import { buildings, portsMatch as defsMatch, type BuildingType } from '../game/placeables/catalog';
import type { Protocol } from '../game/placeables/defs';
import type { Board, CacheMode, Kind, Machine } from '../factory/topology';
import type { Dial, Settings, Tier } from './runtime';

interface Equipment {
	name: string;
	kind: Kind;
	art?: ServiceArt;
	tier: Tier;
	price: number;
	inputs: readonly Protocol[];
	outputs: readonly Protocol[];
	/** For caches: whether misses are fetched by the cache itself or by the caller. */
	cacheMode?: CacheMode;
}
const serviceArts = new Set<string>(serviceArt);
function isServiceArt(art: string | undefined): art is ServiceArt {
	return isStackArt(art) || (art !== undefined && serviceArts.has(art));
}
/** A shop tool is a view of one catalog building that the builder sells. */
function tool(type: BuildingType): Equipment {
	const def = buildings[type];
	if (!def.shop) throw new Error(type + ' is not sold in the installation builder');
	const { kind, price, tier, cacheMode } = def.shop;
	return {
		name: def.name, kind, tier, price, inputs: def.inputs, outputs: def.outputs,
		art: isServiceArt(def.badge) ? def.badge : undefined,
		...(cacheMode ? { cacheMode } : {}),
	};
}
export const equipment = {
	fiber: tool('modem'),
	router: tool('frr'),
	gateway: tool('nginx'),
	app: tool('nodejs'),
	sqlite: tool('sqlite'),
	db: tool('postgresql'),
	replica: tool('postgresql-replica'),
	// Redis is cache-aside: the app reads Redis, then queries the database itself on a miss.
	cache: tool('redis'),
	pool: tool('pgbouncer'),
	queue: tool('rabbitmq'),
	encode: tool('ffmpeg'),
	// A render node renders one job at a time per level: a final frame set or a quick preview.
	render: tool('blender'),
	worker: tool('celery'),
	object: tool('s3'),
	log: tool('kafka'),
	index: tool('elasticsearch'),
	mysql: tool('mysql'),
	mongo: tool('mongodb'),
	cdn: tool('cloudflare'),
	firewall: tool('nftables'),
	cassandra: tool('cassandra'),
	dynamo: tool('dynamodb'),
	neo: tool('neo4j'),
	report: tool('clickhouse'),
	collector: tool('otel'),
	cluster: tool('kube-service'),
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
	return defsMatch(equipment[from], equipment[to]);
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
