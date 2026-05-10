export type RequestType =
	// Legacy types used by intermediate-blog and blog-platform scenarios.
	| 'upload_post' | 'read_blog' | 'user_login' | 'search_blogs' | 'view_feed'
	// Agent-prototype button names (Moonberry Pi). Each maps to one route on
	// the server; see scenarios/basic-blog.ts endpointMap.
	| 'register' | 'login' | 'claim_blogger_identity' | 'publish_post'
	| 'list_bloggers' | 'search' | 'fetch_feed' | 'fetch_post';

export type NodeType =
	| 'internet' | 'gateway' | 'server' | 'database'
	| 'firewall' | 'loadbalancer' | 'cache' | 'queue' | 'worker' | 'cdn';

/**
 * Side of a node a port attaches to. Mirrors grid.ts PortSide; declared here
 * so PortSpec can live alongside NodeDef without a circular import.
 */
export type PortSideRef = 'left' | 'right' | 'top' | 'bottom';

/**
 * Declarative port placement. Resolved by computePortPositions in grid.ts.
 *
 * - `side`: port sits on a node edge. `align` (optional, in node-local
 *   coords relative to the node's center) overrides the grid's evenly-spread
 *   default along the varying axis.
 * - `inside`: port sits inside the node's container at a specific local
 *   coord. Used by adapters embedded in container interiors (e.g. 127.0.0.1
 *   loopback adapter inside the server's storage area).
 * - `corner`: port at one of the node's four corners. Useful for tooltip
 *   anchors, hover indicators, and debug overlays.
 * - `proxy`: port forwards to another node's port — resolved at edge-build
 *   time. Used to make a container expose a child node's port as one of
 *   its own top-level ports (e.g. `server.in@10.0.0.2` proxies to the
 *   inner shared adapter's `outside` port), eliminating the need for a
 *   boundary-stub Connection. `through` is `'<nodeId>.<portId>'`.
 *
 * Phase 5.1 introduces `corner` and `proxy` as defined types; wiring
 * `proxy` resolution into computePortPositions is Phase 5.2.
 */
export type PortSpec =
	| { kind: 'side'; side: PortSideRef; align?: number }
	| { kind: 'inside'; x: number; y: number; side: PortSideRef }
	| { kind: 'corner'; corner: 'tl' | 'tr' | 'bl' | 'br' }
	| { kind: 'proxy'; through: string };

/** Valid packet sizes in game bytes */
export type PacketSize = 1 | 2 | 4 | 8;

export type HttpMethod = 'GET' | 'POST';
export type HttpStatus = 200 | 400 | 404 | 500;

// ─── Packets ───

export interface Packet {
	id: string;
	edgeId: string;
	progress: number;
	direction: 'forward' | 'reverse';
	size: PacketSize;
	meta: PacketMeta;
}

export interface PacketMeta {
	userRequestId: string;
	requestType: RequestType;
	purpose: 'request' | 'response' | 'query' | 'query_response' | 'write' | 'write_ack';
	httpMethod?: HttpMethod;
	httpStatus?: HttpStatus;
	endpoint?: string;
	/** Visual color assigned by the routing rule that emitted this packet */
	color?: string;
	/** Data key being read or written (e.g. "post-42") */
	dataKey?: string;
	/** Size of the data entry in game bytes */
	dataSize?: PacketSize;
	/** Which edge this packet arrived on (set when entering a node's processing queue) */
	sourceEdgeId?: string;
}

// ─── Routing rules ───

export interface RoutingRule {
	id: string;
	match: {
		httpMethod?: HttpMethod;
		endpoint?: string;
		purpose?: PacketMeta['purpose'];
	};
	action: {
		purpose: PacketMeta['purpose'];
		targetIp: string;
		color?: string;
	};
	/**
	 * Per-process thread cap (1–16). When set on a rule whose match.purpose
	 * is 'request' (or undefined), the server admits at most this many
	 * concurrent in-flight tasks for that rule. Excess requests are dropped
	 * (Phase 1). Maps to docs/game/infrastructure.md §"Per-process thread limit".
	 */
	maxThreads?: number;
}

/** Default per-process thread cap when a rule doesn't specify one. */
export const DEFAULT_MAX_THREADS = 4;

/** Default number of CPU cores when a node doesn't specify. Single-core. */
export const DEFAULT_CORE_COUNT = 1;

// ─── Packet visuals & sizing ───

const DEFAULT_PACKET_COLOR = 0x1b2332;

export function getPacketColor(meta: PacketMeta): number {
	if (meta.color) return parseInt(meta.color.replace('#', ''), 16);
	return DEFAULT_PACKET_COLOR;
}

export const RULE_COLOR_PRESETS = [
	{ value: '', label: 'Default (black)' },
	{ value: '#e5534b', label: 'Red' },
	{ value: '#2da44e', label: 'Green' },
	{ value: '#0969da', label: 'Blue' },
	{ value: '#e16f24', label: 'Orange' },
];

export function getPacketSize(requestType: RequestType, purpose: PacketMeta['purpose']): PacketSize {
	switch (purpose) {
		case 'request':
			switch (requestType) {
				// Legacy
				case 'upload_post': return 8;
				case 'read_blog': return 1;
				case 'user_login': return 2;
				case 'search_blogs': return 1;
				case 'view_feed': return 1;
				// Agent buttons
				case 'register': return 2;                  // username + password
				case 'login': return 2;
				case 'claim_blogger_identity': return 2;
				case 'publish_post': return 4;              // post body (variable, default mid)
				case 'list_bloggers': return 1;
				case 'search': return 1;
				case 'fetch_feed': return 1;
				case 'fetch_post': return 1;
			}
			break;
		case 'response':
			switch (requestType) {
				// Legacy
				case 'upload_post': return 1;
				case 'read_blog': return 8;
				case 'user_login': return 2;
				case 'search_blogs': return 4;
				case 'view_feed': return 8;
				// Agent buttons
				case 'register': return 1;                  // success ack
				case 'login': return 1;
				case 'claim_blogger_identity': return 1;
				case 'publish_post': return 1;
				case 'list_bloggers': return 4;             // collection
				case 'search': return 4;
				case 'fetch_feed': return 4;
				case 'fetch_post': return 8;                // post body
			}
			break;
		case 'query': return 1;
		case 'query_response': return 4;
		case 'write': return 4;
		case 'write_ack': return 1;
	}
	return 1;
}

// ─── Helpers ───

export function getNodeIps(nodeId: string, edges: EdgeDef[]): string[] {
	const ips: string[] = [];
	for (const edge of edges) {
		if (edge.from === nodeId) ips.push(edge.fromAdapterIp);
		if (edge.to === nodeId) ips.push(edge.toAdapterIp);
	}
	return ips;
}

export function getReachableTargets(
	nodeId: string, nodes: NodeDef[], edges: EdgeDef[],
): { ip: string; label: string }[] {
	const targets: { ip: string; label: string }[] = [];
	for (const edge of edges) {
		if (edge.from === nodeId) {
			const t = nodes.find((n) => n.id === edge.to);
			targets.push({ ip: edge.toAdapterIp, label: `${edge.toAdapterIp} (${t?.label ?? edge.to})` });
		}
		if (edge.to === nodeId) {
			const t = nodes.find((n) => n.id === edge.from);
			targets.push({ ip: edge.fromAdapterIp, label: `${edge.fromAdapterIp} (${t?.label ?? edge.from})` });
		}
	}
	return targets;
}

// ─── User profiles ───

/**
 * A UserProfile defines a class of user with configurable behavior.
 * Instead of hardcoding how users behave, each profile determines:
 * - What kind of traffic they generate (request weights)
 * - How fast they send requests (burst behavior)
 * - What they tolerate (latency, consistency)
 * - What they expect (response requirements)
 */
export interface UserProfile {
	id: string;
	/** Display name for this user class */
	name: string;
	/** How many users of this type exist */
	count: number;

	// ─── Traffic behavior ───

	/** Per-request-type weight overrides. If not set, uses scenario defaults. */
	requestWeights?: Record<string, number>;
	/**
	 * How fast this user sends requests.
	 * 'steady' = one request every `requestInterval` ms (default)
	 * 'burst' = sends `burstSize` requests rapidly, then waits `burstCooldown` ms
	 * 'idle' = mostly idle, occasional request
	 */
	pattern: 'steady' | 'burst' | 'idle';
	/** For 'steady': ms between requests per user. Lower = more aggressive. */
	requestInterval?: number;
	/** For 'burst': how many requests in one burst */
	burstSize?: number;
	/** For 'burst': ms between bursts */
	burstCooldown?: number;

	// ─── Tolerance ───

	/** Max acceptable latency in ms. Requests slower than this count as "bad experience". */
	latencyTolerance: number;
	/** Timeout in ms. After this, the user gives up entirely. */
	timeout: number;

	// ─── Behavior sequences ───

	/**
	 * Named sequences of requests this user performs.
	 * Each sequence defines a multi-step flow with its own expectations.
	 * When a sequence's expectations are violated (timeout, stale data),
	 * it counts as a bad user experience.
	 *
	 * Examples:
	 * - "write then read" with readAfterWrite=true tests eventual consistency
	 * - "login then browse" tests that auth works before accessing content
	 */
	sequences?: UserSequence[];
}

/**
 * A named sequence of steps a user performs in order.
 * Each step is a fully specified action with its own expectations.
 * If any step fails its expectations, the whole sequence is a bad experience.
 */
export interface UserSequence {
	/** Human-readable name (e.g., "Post then verify", "Login and browse") */
	name: string;
	/** Ordered steps to execute */
	steps: UserStep[];
	/**
	 * Max acceptable total latency for the entire sequence (ms).
	 * If the full sequence end-to-end exceeds this, it's a bad experience.
	 */
	totalLatencyTolerance?: number;
}

/**
 * A single step in a user sequence.
 * Defines what action to take, how to configure it, how long to wait
 * before the next step, and what expectations must be met.
 */
export interface UserStep {
	/** Human-readable name for this step (e.g., "Upload blog post") */
	name: string;
	/** The action to perform */
	action: UserAction;
	/** Ms to wait after this step completes before starting the next step */
	delayAfter?: number;
	/** Max acceptable latency for this individual step (ms) */
	latencyTolerance?: number;
	/**
	 * If true, this step uses the data key written by the most recent
	 * write step in this sequence. Tests read-after-write consistency.
	 */
	readAfterWrite?: boolean;
}

/**
 * A specific action a user can take. This is the "verb" of a step.
 * Each action maps to an HTTP request with configurable parameters.
 */
export interface UserAction {
	/** Which request type this maps to (determines endpoint via endpointMap) */
	requestType: RequestType;
	/** Override the endpoint (if not set, uses endpointMap default) */
	endpoint?: string;
	/** Override the HTTP method (if not set, uses endpointMap default) */
	httpMethod?: HttpMethod;
	/**
	 * Data size to upload (for write actions).
	 * Can be a fixed value or a range [min, max] for variance.
	 */
	dataSize?: PacketSize | [PacketSize, PacketSize];
}

// ─── Node & Edge definitions ───

export interface UserRequest {
	id: string;
	type: RequestType;
	/** Which user profile generated this request */
	userProfileId: string;
	/** Display name of the specific user instance */
	userName: string;
	createdAt: number;
	completedAt: number | null;
	timeout: number;
	state: 'waiting' | 'fulfilled' | 'failed';
	/** Was the latency acceptable to this user? Set on completion. */
	latencyAcceptable?: boolean;
	/** Data key written by this request (for read-after-write tracking) */
	writtenKey?: string;
}

export interface QueueItem {
	packet: Packet;
	remainingTime: number;
}

export interface NodeDef {
	id: string;
	type: NodeType;
	label: string;
	x: number;
	y: number;
	maxQueueSize: number;
	routingRules?: RoutingRule[];
	/**
	 * Max capacity of this node's data store in game bytes.
	 * Only meaningful for database and cache nodes.
	 * Databases: large capacity, persistent.
	 * Caches: smaller capacity, entries evicted (LRU) when full.
	 */
	maxStoreBytes?: number;
	/**
	 * Eviction policy for the embedded DataStore. Default 'fifo' for
	 * backwards compat. 'lru' keeps frequently-read entries hot — useful
	 * for scenarios like Moonberry Pi where a foundational record (e.g.
	 * blogger) gets read repeatedly via fetch_feed.
	 */
	evictionPolicy?: 'fifo' | 'lru';
	/**
	 * Override the default 160×120 node visual with a larger bounded
	 * rectangle. When set, GameRenderer renders the node as a "container"
	 * — a big bordered box with a header bar along the top and an
	 * `interior` Container exposed for sub-renderers (process pipelines
	 * inside servers, agent grid inside internet, etc.). Edges attach to
	 * the box boundary instead of the center.
	 */
	containerSize?: { width: number; height: number };
	/**
	 * Visual-only mirror: when set, this node displays the live store stats
	 * of the referenced node instead of computing its own. Used to surface
	 * a server's *embedded* DataStore as a freestanding "database" node on
	 * the canvas — the simulation routes packets through the embedded store
	 * as before, but the player sees the storage as its own visual element.
	 *
	 * The mirror node should have no edges and no traffic; its stats display
	 * is driven entirely by the GameRenderer reading from `mirrorsNodeId`.
	 */
	mirrorsNodeId?: string;
	/**
	 * Max concurrent connections this node accepts (databases).
	 * Packets beyond this limit wait in queue — their timer doesn't start.
	 * 0 or undefined = unlimited (legacy behavior).
	 */
	maxConnections?: number;
	/**
	 * Number of CPU threads for parallel processing (databases).
	 * When active connections exceed this, processing slows linearly
	 * due to context switching: effective speed = cpuThreads / activeConnections.
	 */
	cpuThreads?: number;
	/**
	 * Connection pool sizes from this node to target nodes, keyed by node ID.
	 * When a server sends a query to a database, it must have an available
	 * connection in its pool. If exhausted, the query waits.
	 */
	connectionPools?: Record<string, number>;
	/**
	 * Virtual CPU speed in vHz (cycles per second).
	 * Per-core compute speed. With N cores, the server can do N * cpuSpeed
	 * cycles of work per second when fully parallel.
	 * Higher = faster processing. Used by the ComputeEngine.
	 */
	cpuSpeed?: number;
	/**
	 * Database vHz (cycles per second) — only meaningful for `database`
	 * nodes. Combined with the per-op cycle costs in
	 * `DATABASE_OP_CYCLES`, gives an emergent processing time per
	 * packet (`cycles / dbSpeed`). Writes cost more cycles than reads,
	 * so writes take longer for the same dbSpeed. Defaults to 10 if
	 * unset (≈ 800ms write / 400ms read at the standard cycle costs).
	 */
	dbSpeed?: number;
	/**
	 * Number of CPU cores. Tasks beyond `coreCount` share the cores —
	 * each task's effective speed is `cpuSpeed * min(1, cores / activeTasks)`.
	 * Allows true parallelism: with 4 cores and 4 active tasks, all four
	 * run at full single-core speed instead of sharing one core's budget.
	 */
	coreCount?: number;
	/**
	 * Connection mode for outbound database connections:
	 * - 'direct': new connection per query (wasteful, high overhead)
	 * - 'pool-sync': connection pool, sync threads (CPU consumed during wait)
	 * - 'pool-async': connection pool, async coroutines (CPU freed during wait)
	 */
	connectionMode?: 'direct' | 'pool-sync' | 'pool-async';
	/**
	 * Declarative named-port positions for this node. When an edge references
	 * a port by `fromPortId`/`toPortId`, computePortPositions resolves the
	 * port from this map instead of using the default grid distribution.
	 *
	 * Replaces the per-renderer `alignPortToContainerAdapter` Y override. See
	 * docs/game/rendering-framework.md.
	 */
	ports?: Record<string, PortSpec>;
}

/**
 * A single entry in a node's data store.
 * Minimal: just a key and a size in game bytes. No actual content —
 * the game doesn't care what's in a blog post, only that it exists
 * and how much space it takes.
 */
export interface DataEntry {
	key: string;
	/** Size in game bytes */
	size: number;
}

export interface EdgeDef {
	id: string;
	from: string;
	to: string;
	/**
	 * Physical kind of the cable. Drives propagation delay via the `Link`
	 * class — see `link.ts`. Latency is NOT a number you set here; it
	 * emerges from `linkType` (propagation) plus per-end `Adapter` bandwidth.
	 */
	linkType: import('./link').LinkType;
	fromAdapterSpeed: number;
	toAdapterSpeed: number;
	fromAdapterIp: string;
	toAdapterIp: string;
	/** Per-adapter packet buffer caps. Falls back to ADAPTER_BUFFER_MAX. */
	fromAdapterBufferMax?: number;
	toAdapterBufferMax?: number;
	/**
	 * Optional named-port references. When set, computePortPositions resolves
	 * the port from `node.ports[fromPortId]` (or toPortId) instead of using
	 * default grid distribution for this edge end.
	 */
	fromPortId?: string;
	toPortId?: string;
}

export interface EdgeAdapterState {
	fromSendBuffer: Packet[];
	fromRecvBuffer: Packet[];
	toSendBuffer: Packet[];
	toRecvBuffer: Packet[];
}

export interface NodeStats {
	queueDepth: number;
	maxQueue: number;
	totalProcessed: number;
	totalDropped: number;
	throughput: number;
	/** Current store usage in game bytes */
	storeUsedBytes: number;
	/** Max store capacity in game bytes */
	storeMaxBytes: number;
	/** Number of entries in the store */
	storeEntryCount: number;
	/** Cache hit rate (caches only, 0-1) */
	cacheHitRate: number;
	/** Active connections (packets currently processing, not waiting) */
	activeConnections: number;
	/** Max connections this node accepts */
	maxConnectionsLimit: number;
	/** CPU threads (legacy) */
	cpuThreadCount: number;
	/** CPU utilization 0.0-1.0 (from ComputeEngine) */
	cpuUtilization: number;
	/** CPU speed in vHz */
	cpuSpeedVHz: number;
	/** Active coroutines (consuming CPU) */
	activeCoroutines: number;
	/** Suspended coroutines (async waiting, not consuming CPU) */
	suspendedCoroutines: number;
}

/** State for tracking connection pool usage on a server */
export interface PoolState {
	/** How many connections are currently in use (queries in flight) */
	used: number;
	/** Max pool size */
	max: number;
}

export interface EdgeStats {
	effectiveBandwidth: number;
	packetsInTransit: number;
	bytesInTransit: number;
	fromSendDepth: number;
	fromRecvDepth: number;
	toSendDepth: number;
	toRecvDepth: number;
	fromAdapterSpeed: number;
	toAdapterSpeed: number;
	fromAdapterBufferMax: number;
	toAdapterBufferMax: number;
}

// ─── Scenario definition ───

export interface ScenarioDef {
	id: string;
	name: string;
	description: string;
	nodes: NodeDef[];
	edges: EdgeDef[];
	requestTypes: RequestType[];
	/** User profiles define the classes of users and their behavior */
	userProfiles: UserProfile[];
	/** Fallback request weights (used when a profile doesn't override) */
	requestWeights: Record<string, number>;
	defaultRps: number;
	endpointMap: Record<string, { method: HttpMethod; endpoint: string }>;
	/**
	 * When true, traffic is generated by the agent system (lib/agent-prototype)
	 * instead of UserManager. The simulation skips UserManager.tick and
	 * `+page.svelte` is responsible for spinning up an AgentSimulation that
	 * emits requests via Simulation.emitRequest. Defaults to false.
	 */
	agentDriven?: boolean;
}

// ─── Defaults by node type ───

export const PROCESSING_DELAYS: Record<string, { min: number; max: number }> = {
	gateway: { min: 150, max: 300 },
	server: { min: 750, max: 1800 },
	server_callback: { min: 150, max: 450 },
	database: { min: 375, max: 1200 },
	firewall: { min: 75, max: 225 },
	loadbalancer: { min: 45, max: 120 },
	cache: { min: 30, max: 90 },
	queue: { min: 75, max: 150 },
	worker: { min: 1200, max: 3000 },
	cdn: { min: 45, max: 120 },
};

export const DEFAULT_QUEUE_SIZE: Record<string, number> = {
	internet: 9999,
	gateway: 20,
	server: 10,
	database: 8,
	firewall: 32,
	loadbalancer: 24,
	cache: 16,
	queue: 32,
	worker: 6,
	cdn: 16,
};

export const DEFAULT_ADAPTER_SPEED: Record<string, number> = {
	internet: 9999,
	gateway: 128,
	server: 64,
	database: 64,
	firewall: 256,
	loadbalancer: 256,
	cache: 128,
	queue: 128,
	worker: 32,
	cdn: 256,
};

export const ADAPTER_BUFFER_MAX = 32;
export const USER_TIMEOUT = 30000;

/**
 * Display time scale factor. Game time is inflated ~100x for visual clarity
 * (so packets move slowly enough to watch). All time values shown to the
 * player are divided by this factor to show real-world-representative numbers.
 *
 * Internal: 500ms game-time for an internal hop → Display: 5ms (realistic).
 * Internal: 9200ms avg latency → Display: 92ms (realistic).
 */
export const DISPLAY_TIME_SCALE = 100;

/** Default data store capacity in game bytes */
export const DEFAULT_STORE_BYTES: Record<string, number> = {
	database: 256,
	cache: 64,
};

/**
 * Per-op cycle costs at a database node. Writes do more work than
 * reads (logging, durability, eviction) so they cost more cycles.
 * Combined with `NodeDef.dbSpeed` (vHz, defaults to 10), the emergent
 * processing time is `cycles / dbSpeed` seconds.
 *
 * Calibrated to land in the same range as the previous `PROCESSING_DELAYS['database']`
 * window (375–1200 ms) so existing scenarios stay balanced:
 *   write @ dbSpeed=10 → 800 ms
 *   read  @ dbSpeed=10 → 400 ms
 */
export const DATABASE_OP_CYCLES = {
	write: 8,
	read: 4,
};

/** Default database vHz when `NodeDef.dbSpeed` is unset. */
export const DEFAULT_DB_SPEED = 10;
