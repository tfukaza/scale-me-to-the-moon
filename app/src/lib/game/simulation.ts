import {
	type Packet,
	type PacketMeta,
	type PacketSize,
	type UserRequest,
	type QueueItem,
	type NodeDef,
	type EdgeDef,
	type EdgeAdapterState,
	type NodeStats,
	type EdgeStats,
	type DataEntry,
	type RoutingRule,
	type ScenarioDef,
	type RequestType,
	PROCESSING_DELAYS,
	ADAPTER_BUFFER_MAX,
	DEFAULT_STORE_BYTES,
	USER_TIMEOUT,
	getPacketSize,
} from './types';

export class Simulation {
	nodes: NodeDef[];
	edges: EdgeDef[];
	scenario: ScenarioDef;

	packets: Packet[] = [];
	nodeQueues: Map<string, QueueItem[]> = new Map();
	adapterState: Map<string, EdgeAdapterState> = new Map();
	private adapterBudgets: Map<string, { fromSend: number; fromRecv: number; toSend: number; toRecv: number }> = new Map();

	userRequests: UserRequest[] = [];
	nodeStats: Map<string, NodeStats> = new Map();
	edgeStats: Map<string, EdgeStats> = new Map();

	/** Per-node data stores (databases store persistently, caches evict LRU) */
	dataStores: Map<string, DataEntry[]> = new Map();

	/** All data keys that have been written to any database — reads pick from these */
	private writtenKeys: string[] = [];
	private nextDataId = 0;

	/** Per-cache hit/miss tracking for hit rate calculation */
	private cacheHits: Map<string, number> = new Map();
	private cacheMisses: Map<string, number> = new Map();

	private nextId = 0;
	private gameTime = 0;
	private spawnTimer = 0;
	private spawnInterval = 1500;

	static readonly NET_TICK = 100;
	private netTickAccumulator = 0;

	private processedTimestamps: Map<string, number[]> = new Map();

	totalServed = 0;
	totalTimedOut = 0;
	totalDropped = 0;
	latencySum = 0;

	get requestsPerSecond(): number { return 1000 / this.spawnInterval; }
	set requestsPerSecond(rps: number) { this.spawnInterval = rps > 0 ? 1000 / rps : 99999; }

	constructor(scenario: ScenarioDef) {
		this.scenario = scenario;

		// Deep copy nodes (with routing rules)
		this.nodes = scenario.nodes.map((n) => ({
			...n,
			routingRules: n.routingRules?.map((r) => ({
				...r, match: { ...r.match }, action: { ...r.action },
			})),
		}));
		this.edges = scenario.edges.map((e) => ({ ...e }));

		this.spawnInterval = 1000 / scenario.defaultRps;

		for (const node of this.nodes) {
			this.nodeStats.set(node.id, {
				queueDepth: 0, maxQueue: node.maxQueueSize,
				totalProcessed: 0, totalDropped: 0, throughput: 0,
				storeUsedBytes: 0, storeMaxBytes: node.maxStoreBytes ?? 0,
				storeEntryCount: 0, cacheHitRate: 0,
			});
			this.nodeQueues.set(node.id, []);
			this.processedTimestamps.set(node.id, []);

			// Initialize data store for database and cache nodes
			if (node.type === 'database' || node.type === 'cache') {
				this.dataStores.set(node.id, []);
				if (node.type === 'cache') {
					this.cacheHits.set(node.id, 0);
					this.cacheMisses.set(node.id, 0);
				}
			}
		}

		for (const edge of this.edges) {
			this.adapterState.set(edge.id, {
				fromSendBuffer: [], fromRecvBuffer: [],
				toSendBuffer: [], toRecvBuffer: [],
			});
			this.adapterBudgets.set(edge.id, { fromSend: 0, fromRecv: 0, toSend: 0, toRecv: 0 });
			this.edgeStats.set(edge.id, {
				effectiveBandwidth: 0, packetsInTransit: 0, bytesInTransit: 0,
				fromSendDepth: 0, fromRecvDepth: 0, toSendDepth: 0, toRecvDepth: 0,
				fromAdapterSpeed: edge.fromAdapterSpeed, toAdapterSpeed: edge.toAdapterSpeed,
			});
		}
	}

	get activeRequests(): number {
		return this.userRequests.filter((r) => r.state === 'waiting').length;
	}

	get avgLatency(): number {
		return this.totalServed > 0 ? this.latencySum / this.totalServed : 0;
	}

	update(dt: number): void {
		this.gameTime += dt;

		this.spawnTimer += dt;
		if (this.spawnTimer >= this.spawnInterval) {
			this.spawnTimer -= this.spawnInterval;
			this.spawnUserRequest();
		}

		this.checkTimeouts();
		this.movePackets(dt);
		this.processQueues(dt);

		this.netTickAccumulator += dt;
		while (this.netTickAccumulator >= Simulation.NET_TICK) {
			this.netTickAccumulator -= Simulation.NET_TICK;
			this.processAdapters(Simulation.NET_TICK);
		}

		this.userRequests = this.userRequests.filter(
			(r) => r.state === 'waiting' || this.gameTime - (r.completedAt ?? 0) < 2000
		);

		this.updateStats();
	}

	private uid(): string { return `${this.nextId++}`; }

	// ─── User requests ───

	/** Pick a random request type using weighted probabilities */
	private pickRequestType(): RequestType {
		const { requestTypes, requestWeights } = this.scenario;
		const r = Math.random();
		let cumulative = 0;
		for (const type of requestTypes) {
			cumulative += requestWeights[type] ?? (1 / requestTypes.length);
			if (r < cumulative) return type;
		}
		return requestTypes[requestTypes.length - 1];
	}

	private spawnUserRequest(): void {
		const { users, endpointMap } = this.scenario;
		const user = users[Math.floor(Math.random() * users.length)];
		const type = this.pickRequestType();
		const requestId = `ur-${this.uid()}`;
		const mapping = endpointMap[type];
		if (!mapping) return;

		this.userRequests.push({
			id: requestId, type, user,
			createdAt: this.gameTime, completedAt: null,
			timeout: USER_TIMEOUT, state: 'waiting',
		});

		// Find the first edge from an internet node
		const internetNode = this.nodes.find((n) => n.type === 'internet');
		if (!internetNode) return;
		const edge = this.edges.find((e) => e.from === internetNode.id);
		if (!edge) return;

		// Generate or pick a data key based on request type
		let dataKey: string | undefined;
		let dataSize: PacketSize | undefined;
		if (mapping.method === 'POST') {
			// Write request — create a new key
			dataKey = `post-${this.nextDataId++}`;
			dataSize = 4;
		} else if (this.writtenKeys.length > 0) {
			// Read request — pick a random existing key
			dataKey = this.writtenKeys[Math.floor(Math.random() * this.writtenKeys.length)];
			dataSize = 4;
		}
		// If no keys exist yet and it's a read, dataKey stays undefined — cache/DB will handle it

		const meta: PacketMeta = {
			userRequestId: requestId,
			requestType: type,
			purpose: 'request',
			httpMethod: mapping.method,
			endpoint: mapping.endpoint,
			dataKey,
			dataSize,
		};
		this.enqueueToAdapter(edge.id, 'from', 'forward', meta);
	}

	private checkTimeouts(): void {
		for (const req of this.userRequests) {
			if (req.state !== 'waiting') continue;
			if (this.gameTime - req.createdAt > req.timeout) {
				req.state = 'failed';
				req.completedAt = this.gameTime;
				this.totalTimedOut++;
			}
		}
	}

	// ─── Adapter buffer management ───

	private enqueueToAdapter(
		edgeId: string, side: 'from' | 'to', direction: 'forward' | 'reverse', meta: PacketMeta,
	): void {
		const state = this.adapterState.get(edgeId);
		if (!state) return;

		const buffer = side === 'from' ? state.fromSendBuffer : state.toSendBuffer;
		if (buffer.length >= ADAPTER_BUFFER_MAX) {
			this.totalDropped++;
			return;
		}

		const size = getPacketSize(meta.requestType, meta.purpose);
		buffer.push({ id: `pkt-${this.uid()}`, edgeId, progress: 0, direction, size, meta });
	}

	// ─── Adapter processing (fixed tick) ───

	private processAdapters(tickMs: number): void {
		for (const edge of this.edges) {
			const state = this.adapterState.get(edge.id)!;
			const budgets = this.adapterBudgets.get(edge.id)!;

			const fromCredit = (edge.fromAdapterSpeed * tickMs) / 1000;
			const toCredit = (edge.toAdapterSpeed * tickMs) / 1000;
			budgets.fromSend += fromCredit;
			budgets.fromRecv += fromCredit;
			budgets.toSend += toCredit;
			budgets.toRecv += toCredit;

			budgets.fromSend = Math.min(budgets.fromSend, edge.fromAdapterSpeed);
			budgets.fromRecv = Math.min(budgets.fromRecv, edge.fromAdapterSpeed);
			budgets.toSend = Math.min(budgets.toSend, edge.toAdapterSpeed);
			budgets.toRecv = Math.min(budgets.toRecv, edge.toAdapterSpeed);

			budgets.fromSend = this.drainSendBuffer(state.fromSendBuffer, budgets.fromSend);
			budgets.fromRecv = this.drainRecvBuffer(state.fromRecvBuffer, edge.from, budgets.fromRecv);
			budgets.toSend = this.drainSendBuffer(state.toSendBuffer, budgets.toSend);
			budgets.toRecv = this.drainRecvBuffer(state.toRecvBuffer, edge.to, budgets.toRecv);
		}
	}

	private drainSendBuffer(buffer: Packet[], budget: number): number {
		while (buffer.length > 0 && budget >= buffer[0].size) {
			const pkt = buffer.shift()!;
			budget -= pkt.size;
			this.packets.push(pkt);
		}
		return budget;
	}

	private drainRecvBuffer(buffer: Packet[], nodeId: string, budget: number): number {
		while (buffer.length > 0 && budget >= buffer[0].size) {
			const pkt = buffer[0];
			budget -= pkt.size;
			buffer.shift();

			const node = this.nodes.find((n) => n.id === nodeId)!;

			if (node.type === 'internet' && pkt.meta.purpose === 'response' && pkt.meta.httpStatus) {
				this.fulfillUserRequest(pkt.meta.userRequestId);
				continue;
			}

			const queue = this.nodeQueues.get(nodeId)!;
			if (queue.length >= node.maxQueueSize) {
				const stats = this.nodeStats.get(nodeId);
				if (stats) stats.totalDropped++;
				this.totalDropped++;
				continue;
			}

			let delayKey = node.type as string;
			if (node.type === 'server' && (pkt.meta.purpose === 'query_response' || pkt.meta.purpose === 'write_ack')) {
				delayKey = 'server_callback';
			}

			const delay = PROCESSING_DELAYS[delayKey];
			const processingTime = delay ? delay.min + Math.random() * (delay.max - delay.min) : 0;
			queue.push({ packet: pkt, remainingTime: processingTime });
		}
		return budget;
	}

	// ─── Processing queues ───

	private processQueues(dt: number): void {
		for (const [nodeId, queue] of this.nodeQueues) {
			const finished: QueueItem[] = [];
			for (const item of queue) {
				item.remainingTime -= dt;
				if (item.remainingTime <= 0) finished.push(item);
			}

			for (const item of finished) {
				const idx = queue.indexOf(item);
				if (idx !== -1) queue.splice(idx, 1);

				const stats = this.nodeStats.get(nodeId);
				if (stats) stats.totalProcessed++;

				const timestamps = this.processedTimestamps.get(nodeId);
				if (timestamps) timestamps.push(this.gameTime);

				this.nodeEmit(nodeId, item.packet);
			}
		}
	}

	// ─── Node emission logic ───

	private nodeEmit(nodeId: string, pkt: Packet): void {
		const node = this.nodes.find((n) => n.id === nodeId);
		if (!node) return;

		// Rule-driven nodes use the routing engine
		if (node.routingRules && node.routingRules.length > 0) {
			this.applyRoutingRules(node, pkt);
			return;
		}

		// Hardcoded fallback behaviors by node type
		const meta = pkt.meta;

		switch (node.type) {
			case 'gateway':
			case 'firewall':
			case 'loadbalancer': {
				// Passthrough: forward requests inward, responses outward
				if (meta.purpose === 'request') {
					const outEdge = this.edges.find((e) => e.from === nodeId);
					if (outEdge) this.enqueueToAdapter(outEdge.id, 'from', 'forward', { ...meta });
				} else if (meta.purpose === 'response') {
					const inEdge = this.edges.find((e) => e.to === nodeId);
					if (inEdge) this.enqueueToAdapter(inEdge.id, 'to', 'reverse', { ...meta });
				} else {
					this.dropPacket(nodeId);
				}
				break;
			}

			case 'database': {
				const store = this.dataStores.get(nodeId);
				const maxBytes = node.maxStoreBytes ?? DEFAULT_STORE_BYTES['database'];
				const currentBytes = store ? store.reduce((sum, e) => sum + e.size, 0) : 0;

				if (meta.purpose === 'write' && meta.dataKey) {
					const entrySize = meta.dataSize ?? 4;

					if (store && !store.find((e) => e.key === meta.dataKey)) {
						// Evict oldest entries if we'd exceed capacity
						while (store.length > 0 && currentBytes + entrySize > maxBytes) {
							store.shift();
						}
						if (currentBytes + entrySize <= maxBytes || store.length === 0) {
							store.push({ key: meta.dataKey, size: entrySize });
						}
					}
					// Track globally so reads can reference this key
					if (!this.writtenKeys.includes(meta.dataKey)) {
						this.writtenKeys.push(meta.dataKey);
					}
				}

				// Respond with ack/response
				const purpose = meta.purpose === 'write' ? 'write_ack' as const : 'query_response' as const;
				const inEdge = this.edges.find((e) => e.to === nodeId);
				if (inEdge) {
					this.enqueueToAdapter(inEdge.id, 'to', 'reverse', { ...meta, purpose });
				}
				break;
			}

			case 'cache': {
				const store = this.dataStores.get(nodeId);
				const maxBytes = node.maxStoreBytes ?? DEFAULT_STORE_BYTES['cache'];

				if (meta.purpose === 'query') {
					// Check if the key is actually in the cache
					const hit = meta.dataKey ? store?.find((e) => e.key === meta.dataKey) : undefined;

					if (hit) {
						// Cache hit — move to end (LRU refresh) and respond immediately
						if (store) {
							const idx = store.indexOf(hit);
							if (idx !== -1) { store.splice(idx, 1); store.push(hit); }
						}
						const hits = this.cacheHits.get(nodeId) ?? 0;
						this.cacheHits.set(nodeId, hits + 1);

						const inEdge = this.edges.find((e) => e.to === nodeId);
						if (inEdge) this.enqueueToAdapter(inEdge.id, 'to', 'reverse', { ...meta, purpose: 'query_response' });
					} else {
						// Cache miss — forward to the first connected database
						const misses = this.cacheMisses.get(nodeId) ?? 0;
						this.cacheMisses.set(nodeId, misses + 1);

						const outEdge = this.edges.find((e) => e.from === nodeId);
						if (outEdge) this.enqueueToAdapter(outEdge.id, 'from', 'forward', { ...meta });
					}
				} else if (meta.purpose === 'query_response') {
					// DB response came back — cache the entry before forwarding
					if (meta.dataKey && store) {
						if (!store.find((e) => e.key === meta.dataKey)) {
							const entrySize = meta.dataSize ?? 4;
							const currentBytes = store.reduce((sum, e) => sum + e.size, 0);
							// Evict LRU entries until there's room
							while (store.length > 0 && currentBytes + entrySize > maxBytes) {
								store.shift();
							}
							store.push({ key: meta.dataKey, size: entrySize });
						}
					}
					// Forward response to caller
					const inEdge = this.edges.find((e) => e.to === nodeId);
					if (inEdge) this.enqueueToAdapter(inEdge.id, 'to', 'reverse', { ...meta });
				} else {
					this.dropPacket(nodeId);
				}
				break;
			}

			case 'queue': {
				if (meta.purpose === 'write') {
					// Ack back to sender
					const inEdge = this.edges.find((e) => e.to === nodeId);
					if (inEdge) this.enqueueToAdapter(inEdge.id, 'to', 'reverse', { ...meta, purpose: 'write_ack' });
					// Forward to worker
					const outEdge = this.edges.find((e) => e.from === nodeId);
					if (outEdge) this.enqueueToAdapter(outEdge.id, 'from', 'forward', { ...meta });
				} else {
					this.dropPacket(nodeId);
				}
				break;
			}

			case 'worker': {
				// Fire and forget — process and discard. No response.
				break;
			}

			case 'cdn': {
				// Serve static content immediately — respond with 200
				const inEdge = this.edges.find((e) => e.to === nodeId);
				if (inEdge) {
					this.enqueueToAdapter(inEdge.id, 'to', 'reverse', {
						...meta, purpose: 'response', httpStatus: 200,
					});
				}
				break;
			}
		}
	}

	private dropPacket(nodeId: string): void {
		const stats = this.nodeStats.get(nodeId);
		if (stats) stats.totalDropped++;
		this.totalDropped++;
	}

	// ─── Routing rules engine ───

	private applyRoutingRules(node: NodeDef, pkt: Packet): void {
		for (const rule of node.routingRules!) {
			if (this.ruleMatches(rule, pkt.meta)) {
				this.executeRule(rule, node, pkt.meta);
				return;
			}
		}
		this.dropPacket(node.id);
	}

	private ruleMatches(rule: RoutingRule, meta: PacketMeta): boolean {
		const m = rule.match;
		if (m.httpMethod && m.httpMethod !== meta.httpMethod) return false;
		if (m.endpoint && m.endpoint !== meta.endpoint) return false;
		if (m.purpose && m.purpose !== meta.purpose) return false;
		return true;
	}

	private executeRule(rule: RoutingRule, sourceNode: NodeDef, meta: PacketMeta): void {
		const target = this.resolveIpToEdgeAndSide(sourceNode.id, rule.action.targetIp);
		if (!target) {
			this.dropPacket(sourceNode.id);
			return;
		}

		const newMeta: PacketMeta = { ...meta, purpose: rule.action.purpose, color: rule.action.color };
		if (rule.action.purpose === 'response') {
			newMeta.httpStatus = 200;
		}

		this.enqueueToAdapter(target.edgeId, target.side, target.direction, newMeta);
	}

	private resolveIpToEdgeAndSide(
		sourceNodeId: string, targetIp: string,
	): { edgeId: string; side: 'from' | 'to'; direction: 'forward' | 'reverse' } | null {
		for (const edge of this.edges) {
			if (edge.from === sourceNodeId && edge.toAdapterIp === targetIp) {
				return { edgeId: edge.id, side: 'from', direction: 'forward' };
			}
			if (edge.to === sourceNodeId && edge.fromAdapterIp === targetIp) {
				return { edgeId: edge.id, side: 'to', direction: 'reverse' };
			}
		}
		return null;
	}

	// ─── Wire ───

	private movePackets(dt: number): void {
		const arrived: Packet[] = [];
		for (const pkt of this.packets) {
			const edge = this.edges.find((e) => e.id === pkt.edgeId);
			if (!edge) continue;
			pkt.progress += (1 / edge.latency) * dt;
			if (pkt.progress >= 1) {
				pkt.progress = 1;
				arrived.push(pkt);
			}
		}

		for (const pkt of arrived) {
			this.packets = this.packets.filter((p) => p.id !== pkt.id);
			this.deliverToRecvBuffer(pkt);
		}
	}

	private deliverToRecvBuffer(pkt: Packet): void {
		const state = this.adapterState.get(pkt.edgeId);
		if (!state) return;

		const buffer = pkt.direction === 'forward' ? state.toRecvBuffer : state.fromRecvBuffer;
		if (buffer.length >= ADAPTER_BUFFER_MAX) {
			this.totalDropped++;
			return;
		}
		buffer.push(pkt);
	}

	private fulfillUserRequest(userRequestId: string): void {
		const req = this.userRequests.find((r) => r.id === userRequestId);
		if (req && req.state === 'waiting') {
			req.state = 'fulfilled';
			req.completedAt = this.gameTime;
			this.totalServed++;
			this.latencySum += this.gameTime - req.createdAt;
		}
	}

	// ─── Stats ───

	private updateStats(): void {
		const window = 3000;

		for (const [nodeId, stats] of this.nodeStats) {
			const queue = this.nodeQueues.get(nodeId);
			const node = this.nodes.find((n) => n.id === nodeId)!;
			stats.queueDepth = queue ? queue.length : 0;
			stats.maxQueue = node.maxQueueSize;

			const timestamps = this.processedTimestamps.get(nodeId);
			if (timestamps) {
				while (timestamps.length > 0 && timestamps[0] < this.gameTime - window) timestamps.shift();
				stats.throughput = (timestamps.length / window) * 1000;
			}

			// Data store stats
			const store = this.dataStores.get(nodeId);
			stats.storeEntryCount = store ? store.length : 0;
			stats.storeUsedBytes = store ? store.reduce((sum, e) => sum + e.size, 0) : 0;
			stats.storeMaxBytes = node.maxStoreBytes ?? DEFAULT_STORE_BYTES[node.type] ?? 0;

			// Cache hit rate
			if (node.type === 'cache') {
				const hits = this.cacheHits.get(nodeId) ?? 0;
				const misses = this.cacheMisses.get(nodeId) ?? 0;
				const total = hits + misses;
				stats.cacheHitRate = total > 0 ? hits / total : 0;
			}
		}

		for (const edge of this.edges) {
			const state = this.adapterState.get(edge.id)!;
			const inTransit = this.packets.filter((p) => p.edgeId === edge.id);
			const bytesInTransit = inTransit.reduce((sum, p) => sum + p.size, 0);

			this.edgeStats.set(edge.id, {
				effectiveBandwidth: Math.min(edge.fromAdapterSpeed, edge.toAdapterSpeed),
				packetsInTransit: inTransit.length,
				bytesInTransit,
				fromSendDepth: state.fromSendBuffer.length,
				fromRecvDepth: state.fromRecvBuffer.length,
				toSendDepth: state.toSendBuffer.length,
				toRecvDepth: state.toRecvBuffer.length,
				fromAdapterSpeed: edge.fromAdapterSpeed,
				toAdapterSpeed: edge.toAdapterSpeed,
			});
		}
	}

	getPacketPosition(pkt: Packet): { x: number; y: number } | null {
		const edge = this.edges.find((e) => e.id === pkt.edgeId);
		if (!edge) return null;

		const fromNode = this.nodes.find((n) => n.id === edge.from)!;
		const toNode = this.nodes.find((n) => n.id === edge.to)!;
		const t = pkt.progress;

		if (pkt.direction === 'forward') {
			return {
				x: fromNode.x + (toNode.x - fromNode.x) * t,
				y: fromNode.y + (toNode.y - fromNode.y) * t,
			};
		} else {
			return {
				x: toNode.x + (fromNode.x - toNode.x) * t,
				y: toNode.y + (fromNode.y - toNode.y) * t,
			};
		}
	}
}
