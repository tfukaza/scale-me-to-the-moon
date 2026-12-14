import { AppModules } from '../factory/app-modules';
import { fiberLease } from '../factory/public-ingress';
import { stackNames, type StackArt } from '../technologies';
import type { ServiceArt } from '../factory/service-art';
import { linksAfterDrop, type CableDrop } from '../factory/cable-drop';
import type { Board, CacheMode, Connection, Kind, Machine } from '../factory/topology';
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
const tools = Object.keys(equipment) as Tool[];
export const ranks: Tier[] = ['New Grad', 'Junior', 'Senior', 'Staff'];
export const toolkit = (tier: Tier) =>
	tools.filter((tool) => ranks.indexOf(equipment[tool].tier) <= ranks.indexOf(tier));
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
export function installSqlite(host: Installed) {
	if (host.tool !== 'app') return false;
	host.modules = new AppModules([{ id: 'sqlite', kind: 'sqlite', open: true }]).snapshot();
	return true;
}
export function portsMatch(from: Tool, to: Tool) {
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
const relays: ReadonlySet<Kind> = new Set(['router', 'balance', 'cache', 'pooler', 'counter']);
/**
 * Whether a tool joins the cable it lands on, and how. A relay takes the cable over. A cache-aside cache hangs off
 * the app, which still queries its database on a miss. A machine that is already cabled (`id`) stays as wired.
 */
export function cableDrop(board: Installation, tool: Tool, cable: Connection, id?: string): CableDrop | undefined {
	const from = board.nodes.find((node) => node.id === cable[0]),
		to = board.nodes.find((node) => node.id === cable[1]);
	if (!from || !to || (id && board.links.some(([a, b]) => a === id || b === id))) return;
	const spec: Equipment = equipment[tool], source: Equipment = equipment[from.tool], target: Equipment = equipment[to.tool];
	// A cable is there for the first thing its source sends that its destination takes.
	const carried = source.outputs.find((port) => target.inputs.includes(port));
	if (!carried || !spec.inputs.includes(carried) || !relays.has(spec.kind)) return;
	if (spec.cacheMode === 'cache-aside') return source.kind === 'app' ? 'branch' : undefined;
	return portsMatch(tool, to.tool) ? 'cut' : undefined;
}
/** Joins a placed machine to the cable it was dropped on. Returns how it joined, or undefined when it did not. */
export function dropOnCable(board: Installation, node: Installed, cable: Connection) {
	const drop = cableDrop(board, node.tool, cable, node.id);
	if (!drop) return;
	board.links = linksAfterDrop(board.links, node.id, cable, drop);
	for (const link of board.links) if (!link[2] && (link[0] === node.id || link[1] === node.id)) link[2] = nextWire(board);
	return drop;
}
export function lease(board: Installation) {
	const fibers = board.nodes.filter((n) => n.tool === 'fiber').length;
	return (
		board.nodes.reduce((total, node) => total + equipment[node.tool].price * node.level, 0) +
		Math.max(0, fibers - 1) * fiberLease
	);
}
export function validInstallation(board: unknown, tier: Tier): board is Installation {
	if (
		!board ||
		typeof board !== 'object' ||
		!('nodes' in board) ||
		!Array.isArray(board.nodes) ||
		!('links' in board) ||
		!Array.isArray(board.links)
	)
		return false;
	const ids = new Set<string>(),
		kit = toolkit(tier);
	for (const n of board.nodes) {
		if (
			!n ||
			!kit.includes(n.tool) ||
			n.kind !== equipment[n.tool as Tool].kind ||
			typeof n.id !== 'string' ||
			ids.has(n.id) ||
			!Number.isFinite(n.x) ||
			!Number.isFinite(n.y) ||
			!Number.isInteger(n.level) ||
			n.level < 1 ||
			n.level > 4 ||
			!n.settings ||
			typeof n.settings !== 'object' ||
			Object.values(n.settings).some((value) => typeof value !== 'string')
		)
			return false;
		ids.add(n.id);
	}
	const nodes = new Map<string, Installed>(board.nodes.map((n) => [n.id, n]));
	return board.links.every((link) => {
		if (!Array.isArray(link)) return false;
		const from = nodes.get(link[0]),
			to = nodes.get(link[1]);
		if (!from || !to || from === to) return false;
		return portsMatch(from.tool, to.tool);
	});
}
const webTools: Partial<Record<Kind, Tool>> = {
	client: 'fiber',
	router: 'router',
	balance: 'gateway',
	app: 'app',
	primary: 'db',
	replica: 'replica',
	cache: 'cache',
};
export function importWebBoard(source: Board): Installation | undefined {
	const board = makeInstallation();
	for (const old of source.nodes) {
		const tool = webTools[old.kind];
		if (!tool) return;
		const n = install(board, tool, old.x, old.y, old.id);
		Object.assign(n, old, { tool, art: equipment[tool].art, settings: {} });
		if (tool === 'cache' && old.cachePolicy)
			Object.assign(n.settings, {
				ttl: String(old.cachePolicy.ttl),
				eviction: old.cachePolicy.eviction === 'fifo' ? 'First in, first out' : 'Least recently used',
			});
		if (tool === 'app') n.settings.author = source.authorPrimary ? 'Primary' : 'Shared read path';
	}
	board.links = source.links.map((link) => [...link]);
	board.authorPrimary = source.authorPrimary;
	board.replicaShare = source.replicaShare;
	board.nextLink = source.nextLink ?? source.links.length;
	return validInstallation(board, 'New Grad') ? board : undefined;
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
