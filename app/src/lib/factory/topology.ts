import type { InstancePhase, ServiceArt } from './service-art';
import type { AssignedPod } from './cluster';
import type { Hazard } from './incidents';
import type { AppModuleSnapshot } from './app-modules';
export const machines = {
	counter: {
		name: 'Click workers',
		group: 'Compute',
		price: 0,
		capacity: 8,
		desc: 'Consumes accepted click events on allocated app slots and delivers them over a private reporting connection.',
	},
	report: {
		name: 'Reporting store',
		group: 'Storage',
		price: 0,
		capacity: 0,
		desc: 'Receives click reports from connected workers. A second reporting destination can take over during an outage.',
	},
	router: {
		name: 'Edge router',
		group: 'Network',
		price: 5,
		capacity: 420,
		desc: 'Forwards client traffic through connected ports. A second ingress path can keep service available during a port outage.',
	},
	client: {
		name: 'Modem',
		group: 'Traffic',
		price: 0,
		capacity: 500,
		desc: 'Public requests enter here through the provider’s fiber. Wire the socket to a router, load balancer, or app server.',
	},
	balance: {
		name: 'Load balancer',
		group: 'Network',
		price: 4,
		capacity: 360,
		desc: 'Distributes incoming requests across connected application servers.',
	},
	pooler: {
		name: 'Connection pooler',
		group: 'Storage',
		price: 3,
		capacity: 2000,
		desc: 'Keeps a few database connections open and lends one to each query, so callers share them instead of opening their own.',
	},
	app: {
		name: 'App server',
		group: 'Compute',
		price: 8,
		capacity: 88,
		desc: 'Runs the prebuilt read and update operations. Connect storage to serve records.',
	},
	primary: {
		name: 'Primary database',
		group: 'Storage',
		price: 12,
		capacity: 60,
		desc: 'Commits edits and serves the latest version of each record.',
	},
	cache: {
		name: 'Cache',
		group: 'Storage',
		price: 5,
		capacity: 320,
		desc: 'Serves repeat reads from memory. Cache lifetime (TTL) controls when copies expire.',
	},
	replica: {
		name: 'Read replica',
		group: 'Storage',
		price: 7,
		capacity: 60,
		desc: 'Serves a copy of the primary, two seconds behind committed writes.',
	},
	edge: {
		name: 'CDN',
		group: 'Network',
		price: 5,
		capacity: 4000,
		desc: 'Answers repeat requests for large files from copies near the viewer and passes everything else to the origin.',
	},
	stream: {
		name: 'Event log',
		group: 'Data',
		price: 7,
		capacity: 5000,
		desc: 'Appends events as they arrive and hands them on in batches, once a second, to the store cabled after it.',
	},
	olap: {
		name: 'Analytics store',
		group: 'Data',
		price: 8,
		capacity: 400,
		desc: 'Adds up batches of events in columns, so counts and rankings stay cheap however many events arrive.',
	},
	broker: {
		name: 'Job queue',
		group: 'Compute',
		price: 0,
		capacity: 2000,
		desc: 'Holds jobs until a worker is free to take one, and confirms each job to its sender as soon as it is queued.',
	},
	encoder: {
		name: 'Transcoding workers',
		group: 'Compute',
		price: 8,
		capacity: 60,
		desc: 'Takes jobs from a queue, one per slot, and stores what it made in object storage.',
	},
	object: {
		name: 'Object storage',
		group: 'Storage',
		price: 3,
		capacity: 400,
		desc: 'Keeps large files such as videos and serves them by key. Work grows with the size of each file.',
	},
} as const;
export type Kind = keyof typeof machines;
export type CacheMode = 'read-through' | 'cache-aside';
/**
 * What a cache does when a record it holds is edited:
 * - `around` (write-around): the edit goes to the database only and the cached copy stays until it expires.
 * - `invalidate`: after the commit, the writer deletes the cached copy, so the next read misses and refetches.
 * - `through` (write-through): the edit updates the database and the cached copy before it is acknowledged.
 * - `behind` (write-behind, write-back): the cache accepts the edit, acknowledges it at once and writes it to
 *   the database later, coalescing repeated edits. Edits not yet written are lost if the cache goes down.
 */
export type CacheWrites = 'around' | 'invalidate' | 'through' | 'behind';
export const defaultFlushMs = 1000;
export function cacheWrites(machine: Machine): CacheWrites {
	return machine.kind === 'cache' ? machine.cacheWrites ?? 'around' : 'around';
}
/** Whether a cache fetches misses from the stores it is cabled to. See `Machine.cacheMode`. */
export function readsThrough(machine: Machine) {
	return machine.kind === 'cache' && machine.cacheMode !== 'cache-aside';
}
/**
 * A database connection pooler such as PgBouncer. It sits between callers and their database and passes
 * each query through on a pooled connection, so data lookups see through it to the stores behind it.
 */
export function isPooler(machine: Machine) {
	return machine.kind === 'pooler';
}
/** Service completions per simulated second at the installed level. */
export function serviceCapacity(machine: Machine) {
	return (machine.baseCapacity ?? machines[machine.kind].capacity) * machine.level;
}
export interface Machine {
	/** The mounted deck dimensions in board units. */
	span?: { width: number; height: number };
	/** An installed handler can be inspected without replacing the machine. */
	program?: {
		readonly grid: import('../game/resources/module-grid').Grid;
		readonly width: number;
		readonly traces: readonly import('../game/resources/module-grid').Trace[];
		readonly storeys?: number;
		readonly floorStates?: readonly { ready: boolean; traces: readonly import('../game/resources/module-grid').Trace[] }[];
	};
	region?: string;
	baseCapacity?: number;
	id: string;
	kind: Kind;
	label: string;
	x: number;
	y: number;
	level: number;
	art?: ServiceArt;
	modules?: readonly AppModuleSnapshot[];
	instancePhase?: InstancePhase;
	fixed?: boolean;
	copies?: readonly InstancePhase[];
	cluster?: { kind: 'socket' } | { kind: 'host'; pods: readonly AssignedPod[] };
	healthChecks?: boolean;
	writerId?: string;
	datasetId?: string;
	sourceId?: string;
	replicationPaused?: boolean;
	replicationCable?: boolean;
	role?: 'mirror';
	externalAuthority?: boolean;
	independentTransit?: boolean;
	splitRouting?: boolean;
	fiberSlot?: number;
	cachePolicy?: { ttl: number; entries: number; eviction?: 'fifo' | 'lru' };
	/**
	 * How a cache fills on a miss. `read-through` caches fetch from the store they are cabled to.
	 * `cache-aside` caches (Redis) never talk to a database: the caller queries its own store on a miss,
	 * so a cable from the cache to a store carries no traffic. Boards that predate this field read through.
	 */
	cacheMode?: CacheMode;
	/** How edits treat this cache's copy of a record. Boards without it write around the cache. */
	cacheWrites?: CacheWrites;
	/** For write-behind caches: how often buffered edits are written to the database. */
	flushMs?: number;
	/** Connection pool a caller keeps per database: PgBouncer's server pool size and how long clients may wait. */
	connections?: { pool: number; waitMs: number };
	/** A job queue's lane: it takes only jobs of this lane. Unset, it takes every job. */
	lane?: string;
	/** A worker's preferred lane: its slots check a queue of this lane before the other queues cabled to it. */
	first?: string;
	/** Job slots a worker runs per capacity level. Unset, a worker runs `slotsPerLevel` (an FFmpeg runs one per core). */
	slots?: number;
	/** PostgreSQL `max_connections`: open connections the database accepts before it refuses new ones. */
	maxConnections?: number;
}
// The first two fields preserve the endpoint-pair format of earlier blueprints.
export interface RimPort {
	side: 'left' | 'right' | 'top' | 'bottom';
	offset: number;
}
export type CableRims = Partial<Record<string, RimPort>>;
export type Connection = [from: string, to: string, installation?: string, replyPolicy?: 'block', rims?: CableRims];
export const machineArt = (kind: Kind) =>
	kind === 'counter' || kind === 'encoder' ? 'app' : kind === 'report' || kind === 'object' ? 'primary'
		: kind === 'pooler' || kind === 'broker' || kind === 'stream' ? 'balance' : kind === 'edge' ? 'cache'
		: kind === 'olap' ? 'primary' : kind;
export interface PlatformBounds {x:number; y:number; width:number; height:number}
export interface Board {
	/** Show a topology through physical patch panels. Listed links are WAN trunks. */
	fabricWAN?: readonly string[];
	infrastructure?: import('../game/infrastructure/plan').Infrastructure;
	publicIngress?: { id: string; next?: string; status: '' | 'Offline' | 'Cable offline' | 'Disconnected' };
	platforms?: PlatformBounds[];
	bays?: (PlatformBounds & { id:string; label:string; anchor:string })[];
	squareDeck?: boolean;
	deckLength?: number;
	nodes: Machine[];
	links: Connection[];
	nextDevice?: Partial<Record<Kind, number>>;
	nextLink?: number;
	authorPrimary: boolean;
	replicaShare: number;
}
export interface Offer {
	id: string;
	name: string;
	client: string;
	number: string;
	description: string;
	peak: number;
	hot: number;
	keys: number;
	budget: number;
	reward: number;
	mix: string;
	hazard?: Hazard;
	requireFreshReads?: boolean;
	sharedPublication?: boolean;
	/** Who the customers are, for labels: shoppers and merchants. Readers and authors when unset. */
	audience?: 'shop';
	/** The featured record's headline before its first edit. */
	headline?: string;
	/**
	 * Keeps a second-by-second record of demand and replies through each surge, and of what the player changed
	 * during it, so an outage can be graded by how long service was missing.
	 */
	outageRecord?: boolean;
	/** Rush start offsets in seconds from surge onset. Defaults to a single opening rush. */
	rush?: { seconds: number; multiplier: number; offsets?: readonly number[] };
}
export const offers: Offer[] = [
	{
		id: 'blog',
		mix: 'Most readers open the same featured post.',
		name: 'The viral blog',
		client: 'Lunar Press',
		number: '01',
		description:
			'A front-page feature is about to send a wave of readers to a small publishing service.',
		peak: 104,
		hot: 0.84,
		keys: 250,
		budget: 48,
		reward: 240,
		sharedPublication: true,
		headline: 'A field guide to the lunar coast',
	},
	{
		id: 'catalog',
		mix: 'Shoppers browse 1,600 products with little overlap.',
		name: 'Catalog launch',
		client: 'Orbit Supply',
		number: '02',
		description:
			'A storewide launch sends shoppers across a wide catalog while merchants update prices.',
		peak: 109,
		hot: 0.04,
		keys: 1600,
		budget: 52,
		reward: 320,
		sharedPublication: true,
		audience: 'shop',
	},
	{
		id: 'relay',
		number: '04',
		name: 'Orbital relay',
		client: 'Meridian Network',
		description:
			'A ground station goes dark during a live broadcast. Keep the remaining application pool serving the audience.',
		peak: 114,
		hot: 0.8,
		keys: 350,
		budget: 60,
		reward: 460,
		hazard: 'app-outage',
		outageRecord: true,
		mix: 'Most viewers request the live broadcast page. Each app server can process 88 requests/s per size unit.',
	},
	{
		id: 'archive',
		number: '05',
		name: 'Archive night',
		client: 'Umbra Library',
		description:
			'An archive release collides with storage compaction. Readers still expect the latest dispatch on time.',
		peak: 87,
		hot: 0.89,
		keys: 700,
		budget: 56,
		reward: 510,
		hazard: 'disk-pressure',
		requireFreshReads: true,
		mix: 'Nine in ten readers open the same dispatch. Rare requests spread across the archive.',
	},
];
export const fiberMount = { x: 0, y: 177.5 } as const;
export const fiberSockets = [0, 112, -112] as const;
export function fiberSocket(slot = 0) {
	return { x: fiberMount.x, y: fiberMount.y + (fiberSockets[slot] ?? 0) };
}

export const tileSize = 32;
export const machineRadius = 1.5 * tileSize;
export const platformRadius = 2 * tileSize;
export function footprintRadius(kind: Kind, art?: string) {
	if (art === 'nodejs' || art === 'app' || (!art && kind === 'app')) return platformRadius;
	return kind === 'client' && (!art || art === 'client') ? tileSize / 2 : machineRadius;
}
// Legacy installations store free positions. Resolve the displayed footprint,
// input targets and routing against the same tile centers, without moving saves.
// The edge intake occupies the first cell. Its two outer rows cantilever west.
export function gridMachine<T extends Machine>(node: T, deck: { x: number; y: number }): T {
	const radius = footprintRadius(node.kind, node.art);
	const x = tileCenter(node.x, deck.x, node.span ? node.span.width / 2 : radius);
	const y = tileCenter(node.y, deck.y, node.span ? node.span.height / 2 : radius);
	return x === node.x && y === node.y ? node : { ...node, x, y };
}

export function platformAt<T extends PlatformBounds>(platforms: readonly T[] | undefined, p: { x: number; y: number }) {
	return platforms?.find(d => p.x >= d.x && p.x < d.x + d.width && p.y >= d.y && p.y < d.y + d.height);
}

export function machineGrid(board: Board) {
	const deck = deckBounds(board);
	return board.nodes.map(n => gridMachine(n, platformAt(board.platforms, n) ?? deck));
}

export function footprintOccupied(board: Board, target: { x: number; y: number }, except?: string, radius = machineRadius) {
	return occupiedAt(machineGrid(board), target, except, radius);
}

export function occupiedAt(nodes: readonly Machine[], target: { x: number; y: number }, except?: string, radius: number | NonNullable<Machine['span']> = machineRadius) {
	const width = typeof radius === 'number' ? radius * 2 : radius.width;
	const height = typeof radius === 'number' ? radius * 2 : radius.height;
	return nodes.some(n => {
		const span = n.span ?? squareSpan(footprintRadius(n.kind, n.art));
		return n.id !== except && Math.abs(n.x - target.x) * 2 < span.width + width &&
			Math.abs(n.y - target.y) * 2 < span.height + height;
	});
}

export const squareSpan = (radius: number) => ({ width: radius * 2, height: radius * 2 });

// Tile centers are measured from the deck edge, before isometric projection.
export function tileCenter(value: number, edge = 0, radius = machineRadius) {
	// Even-width decks straddle an intersection. Odd-width equipment
	// straddles a tile centre. Both have their walls on grid lines.
	if (radius % tileSize === 0) return edge + Math.round((value - edge) / tileSize) * tileSize;
	return edge + (Math.floor((value - edge) / tileSize) + 0.5) * tileSize;
}

export const extensionLength = 160;
export const squareDeckSide = 576;
export function deckBounds(board: Board) {
	if (board.squareDeck) {
		// Square decks grow on both axes around the fiber mount. Growing in 64-unit steps keeps
		// the half-height a whole number of tiles, so the tile grid stays aligned with machines.
		const length = board.deckLength;
		const side = length && Number.isSafeInteger(length) && length > squareDeckSide
			? squareDeckSide + Math.ceil((length - squareDeckSide) / (2 * tileSize)) * 2 * tileSize
			: squareDeckSide;
		return { x: 0, y: fiberMount.y - side / 2, width: side, height: side, base: squareDeckSide };
	}
	const height = 355;
	const base = 1000;
	const length = board.deckLength;
	const width = length && Number.isSafeInteger(length) && length > base ? length : base;
	return { x: 0, y: fiberMount.y - height / 2, width, height, base };
}

export function nearestOpenTile(board: Board, preferred: { x: number; y: number }, radius = machineRadius) {
	const { width, y, height } = deckBounds(board);
	const nodes = machineGrid(board);
	let nearest: { x: number; y: number } | undefined;
	let distance = Infinity;
	for (let x = radius; x <= width - radius; x += tileSize) {
		for (let row = y + radius; row <= y + height - radius; row += tileSize) {
			const candidateDistance = Math.hypot(x - preferred.x, row - preferred.y);
			if (candidateDistance >= distance || occupiedAt(nodes, { x, y: row }, undefined, radius)) continue;
			nearest = { x, y: row };
			distance = candidateDistance;
		}
	}
	return nearest;
}

export function restoreBoardLayout(board: Board) {
	const top = deckBounds(board).y;
	for (const node of board.nodes) {
		if (node.kind === 'client') {
			Object.assign(node, fiberSocket(node.fiberSlot));
			if (node.label === 'Clients' || node.label === 'Fiber handoff') node.label = machines.client.name;
		} else moveMachine(node, node.x, node.y, top);
	}
	const byId = new Map(board.nodes.map((node) => [node.id, node]));
	const connected = new Set(board.links.map(([from, to]) => from + '>' + to));
	board.links = board.links.filter((cable) => {
		const [from, to] = cable;
		const machine = byId.get(from), fiber = byId.get(to);
		if (fiber?.kind !== 'client' || !machine || cableDirection(machine, fiber)[0] !== fiber) return true;
		const key = to + '>' + from;
		if (connected.has(key)) return false;
		connected.add(key);
		cable[0] = to;
		cable[1] = from;
		return true;
	});
}

export function fiberConnection(board: Board, id?: string) {
	const source = board.nodes.find((n) => n.kind === 'client' && (id === undefined || n.id === id));
	// A cable is checked when it is laid, so any cable from the fiber to a machine on the floor connects it.
	const connected = !!source && board.links.some(([from, to]) => from === source.id && board.nodes.some((node) => node.id === to));
	const destination = board.nodes.find((n) => n.kind === 'router')
		?? board.nodes.find((n) => n.kind === 'balance')
		?? board.nodes.find((n) => n.kind === 'app');
	return { source, connected, destination };
}

export function fiberInstruction(board: Board) {
	const { connected, destination } = fiberConnection(board);
	if (connected) return '';
	return destination
		? 'Drag from the modem to the ' + machines[destination.kind].name.toLowerCase() + '.'
		: 'Build a router, load balancer, or app server to connect the modem.';
}

export function starter(ingress: 'disconnected' | 'connected' = 'disconnected'): Board {
	const board: Board = {
		nodes: [
			{ id: 'clients', kind: 'client', label: machines.client.name, ...fiberMount, level: 1 },
			{ id: 'lb1', kind: 'balance', label: 'Load balancer', x: 325, y: 185, level: 1 },
			{ id: 'app1', kind: 'app', label: 'App server 01', x: 570, y: 96, level: 1 },
			{ id: 'app2', kind: 'app', label: 'App server 02', x: 570, y: 278, level: 1 },
			{ id: 'db1', kind: 'primary', label: 'Primary database', x: 862, y: 185, level: 1 },
		],
		links: [
			['lb1', 'app1'],
			['lb1', 'app2'],
			['app1', 'db1'],
			['app2', 'db1'],
		],
		authorPrimary: true,
		replicaShare: 50,
	};
	if (ingress === 'connected') board.links.unshift(['clients', 'lb1']);
	restoreBoardLayout(board);
	identifyInstallations(board);
	return board;
}

export function publishingStarter(withCache: boolean): Board {
	const board: Board = {
		nodes: [
			{ id: 'clients', kind: 'client', label: machines.client.name, ...fiberMount, level: 1 },
			{ id: 'app1', kind: 'app', label: machines.app.name, x: 320, y: 180, level: 2 },
			{ id: 'db1', kind: 'primary', label: machines.primary.name, x: 700, y: 180, level: 1 },
		],
		links: [['clients', 'app1'], ['app1', 'db1']],
		authorPrimary: true,
		replicaShare: 50,
	};
	restoreBoardLayout(board);
	identifyInstallations(board);
	if (withCache) {
		const cache = place(board, 'cache', 550, 50)!;
		link(board, board.nodes[1], cache);
		link(board, cache, board.nodes[2]);
	}
	return board;
}

export const copyBoard = (b: Board): Board => JSON.parse(JSON.stringify(b));
export const hourly = (b: Board) =>
	b.nodes.reduce((sum, n) => sum + machines[n.kind].price * n.level, 0);
export function compatible(a: Kind, b: Kind) {
	return (
		(a === 'client' && (b === 'router' || b === 'balance' || b === 'app' || b === 'edge')) ||
		(a === 'router' && (b === 'balance' || b === 'app' || b === 'edge')) ||
		(a === 'edge' && (b === 'balance' || b === 'app')) ||
		(a === 'primary' && b === 'replica') ||
		(a === 'counter' && b === 'report') ||
		(a === 'app' && b === 'counter') ||
		(a === 'balance' && b === 'app') ||
		(a === 'app' && ['primary', 'replica', 'cache', 'pooler', 'object', 'broker', 'stream'].includes(b)) ||
		(a === 'stream' && (b === 'olap' || b === 'primary')) ||
		(a === 'broker' && b === 'encoder') ||
		(a === 'encoder' && b === 'object') ||
		(a === 'cache' && ['primary', 'replica', 'pooler'].includes(b)) ||
		(a === 'pooler' && (b === 'primary' || b === 'replica'))
	);
}

// The fiber is the public traffic source regardless of which handle starts the drag.
export function cableDirection(from: Machine, to: Machine): [Machine, Machine] {
	return to.kind === 'client' && compatible(to.kind, from.kind) ? [to, from] : [from, to];
}

export function cableMismatch(a: Machine, b: Machine) {
	if (compatible(a.kind, b.kind)) return '';
	if (a.kind === 'client' || a.kind === 'balance' || a.kind === 'router')
		return b.label + ' cannot accept web requests from ' + a.label + '. ' +
			(b.kind === 'cache' ? 'Cache accepts key lookups.' : b.kind === 'primary' || b.kind === 'replica' ? 'Database accepts queries.' : '');
	return a.label + ' has no operation that uses ' + b.label + ' on this cable.';
}

// Replication and reporting delivery are one-way workloads. Web, cache and query calls expect replies.
export function carriesReplies(source: Machine, target: Machine) {
	return compatible(source.kind, target.kind) && source.kind !== 'primary' &&
		source.kind !== 'counter';
}

export function setReplyBlock(board: Board, installation: string, blocked: boolean) {
	const wire = board.links.find(link => link[2] === installation);
	if (!wire) return;
	if (blocked) wire[3] = 'block';
	else if (wire[4]) wire[3] = undefined;
	else wire.length = 3;
}

export function wireExplanation(board: Board, from: string, to: string) {
	const a = board.nodes.find(n => n.id === from);
	const b = board.nodes.find(n => n.id === to);
	return a && b ? cableMismatch(...cableDirection(a, b)) : '';
}

export function link(b: Board, a: Machine, c: Machine, replace?: Connection, rims?: CableRims) {
	const [source, destination] = cableDirection(a, c);
	if (source.id === destination.id) return false;
	const existing = b.links.find(([from, to]) => from === source.id && to === destination.id);
	if (existing) {
		if (!replace || existing[2] !== replace[2] || existing[0] !== replace[0] || existing[1] !== replace[1] || !rims) return false;
		existing[4] = rims;
		return true;
	}
	const index = replace
		? b.links.findIndex(([from, to, id]) => from === replace[0] && to === replace[1] && id === replace[2])
		: b.links.length;
	if (index === -1) return false;
	if (source.kind === 'primary' && destination.kind === 'replica') {
		if (!destination.replicationCable) destination.sourceId = source.id;
		destination.replicationCable = true;
	}
	if ((source.kind === 'app' || source.kind === 'cache') && destination.kind === 'primary' && !source.writerId)
		source.writerId = b.links.find(([from, to]) => from === source.id && b.nodes.some(n => n.id === to && n.kind === 'primary'))?.[1] ?? destination.id;
	const wire: Connection = [source.id, destination.id, nextLinkId(b)];
	if (rims) wire[4] = rims;
	b.links[index] = wire;
	return true;
}
export function place(b: Board, kind: Kind, x: number, y: number) {
	if (kind === 'client') return null;

	b.nextDevice ??= {};
	let i = b.nextDevice[kind] ?? 1;
	while (b.nodes.some((n) => n.id === kind + i)) i++;
	b.nextDevice[kind] = i + 1;
	const n: Machine = {
		id: kind + i,
		kind,
		label: machines[kind].name + ' ' + String(i).padStart(2, '0'),
		x: tileCenter(x, 0, footprintRadius(kind)),
		y: tileCenter(y, deckBounds(b).y, footprintRadius(kind)),
		level: 1,
	};
	if (kind === 'replica') n.sourceId = b.nodes.find(m => m.kind === 'primary')?.id;
	b.nodes.push(n);
	growDeckFor(b, n.x);
	return n;
}

export function growDeckFor(board: Board, x: number) {
	if (board.platforms?.length) return;
	const { width } = deckBounds(board);
	if (x > width) board.deckLength = width + Math.ceil((x - width + machineRadius) / extensionLength) * extensionLength;
}

function nextLinkId(board: Board) {
	board.nextLink = (board.nextLink ?? 0) + 1;
	return 'wire-' + board.nextLink;
}
export function identifyInstallations(board: Board) {
	board.nextDevice ??= {};
	for (const node of board.nodes) {
		const serial = Number(node.id.match(/\d+$/)?.[0] ?? 0);
		board.nextDevice[node.kind] = Math.max(board.nextDevice[node.kind] ?? 1, serial + 1);
	}
	for (const wire of board.links) {
		wire[2] ??= nextLinkId(board);
		const from = board.nodes.find(n => n.id === wire[0]);
		if (from && (from.kind === 'app' || from.kind === 'cache') && board.nodes.some(n => n.id === wire[1] && n.kind === 'primary'))
			from.writerId ??= wire[1];
	}
	for (const reader of board.nodes) if (reader.kind === 'replica')
		reader.sourceId ??= board.nodes.find(n => n.kind === 'primary')?.id;
}
export function moveMachine(node: Machine, x: number, y: number, top = 0) {
	if (node.kind === 'client') return;
	const radius = footprintRadius(node.kind, node.art);
	node.x = tileCenter(x, 0, radius);
	node.y = tileCenter(y, top, radius);
}

export function resizeMachine(node: Machine, amount: number) {
	if (node.kind === 'client') return;
	node.level = Math.max(1, Math.min(4, node.level + amount));
}

export function uninstall(board: Board, id: string) {
	if (board.nodes.find((n) => n.id === id)?.kind === 'client') return false;
	board.nodes = board.nodes.filter((n) => n.id !== id);
	board.links = board.links.filter(([a, b]) => a !== id && b !== id);
	return true;
}
