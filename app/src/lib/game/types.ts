export type RequestType = 'upload_post' | 'read_blog' | 'user_login' | 'search_blogs' | 'view_feed';

export type NodeType =
	| 'internet' | 'gateway' | 'server' | 'database'
	| 'firewall' | 'loadbalancer' | 'cache' | 'queue' | 'worker' | 'cdn';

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
}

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
				case 'upload_post': return 8;
				case 'read_blog': return 1;
				case 'user_login': return 2;
				case 'search_blogs': return 1;
				case 'view_feed': return 1;
			}
			break;
		case 'response':
			switch (requestType) {
				case 'upload_post': return 1;
				case 'read_blog': return 8;
				case 'user_login': return 2;
				case 'search_blogs': return 4;
				case 'view_feed': return 8;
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

// ─── Node & Edge definitions ───

export interface UserRequest {
	id: string;
	type: RequestType;
	user: string;
	createdAt: number;
	completedAt: number | null;
	timeout: number;
	state: 'waiting' | 'fulfilled' | 'failed';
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
	latency: number;
	fromAdapterSpeed: number;
	toAdapterSpeed: number;
	fromAdapterIp: string;
	toAdapterIp: string;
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
}

// ─── Scenario definition ───

export interface ScenarioDef {
	id: string;
	name: string;
	description: string;
	nodes: NodeDef[];
	edges: EdgeDef[];
	requestTypes: RequestType[];
	users: string[];
	requestWeights: Record<string, number>;
	defaultRps: number;
	endpointMap: Record<string, { method: HttpMethod; endpoint: string }>;
}

// ─── Defaults by node type ───

export const PROCESSING_DELAYS: Record<string, { min: number; max: number }> = {
	gateway: { min: 100, max: 200 },
	server: { min: 500, max: 1200 },
	server_callback: { min: 100, max: 300 },
	database: { min: 250, max: 800 },
	firewall: { min: 50, max: 150 },
	loadbalancer: { min: 30, max: 80 },
	cache: { min: 20, max: 60 },
	queue: { min: 50, max: 100 },
	worker: { min: 800, max: 2000 },
	cdn: { min: 30, max: 80 },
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

/** Default data store capacity in game bytes */
export const DEFAULT_STORE_BYTES: Record<string, number> = {
	database: 256,
	cache: 64,
};
