import type {
	Packet, PacketMeta, NodeDef, EdgeDef, NodeStats, EdgeStats,
	ScenarioDef,
} from './types';
import { PROCESSING_DELAYS, getPacketSize } from './types';
import { Adapter } from './adapter';
import { Link } from './link';
import { PacketTransport } from './transport';
import { UserManager, type UserPopulationMember } from './users';
import { RequestTracker } from './requests';
import { StatsCollector } from './stats';
import { GameNode, type EmitResult } from './nodes/base';
import { ServerNode } from './nodes/server';
import { createNode } from './nodes/index';
import { logEvent } from '../dev/event-log';

const NET_TICK = 100;

/**
 * Simulation v2 — thin orchestrator that composes modular subsystems.
 * Maintains the same public interface as the original Simulation class
 * so the renderer doesn't need to change.
 */
export class Simulation {
	// ─── Public interface (used by renderer) ───
	readonly scenario: ScenarioDef;
	nodes: NodeDef[];
	edges: EdgeDef[];

	get packets(): readonly Packet[] { return this.transport.inFlightPackets; }
	get nodeStats(): Map<string, NodeStats> { return this.stats.nodeStats; }
	get edgeStats(): Map<string, EdgeStats> { return this.stats.edgeStats; }
	get activeRequests(): number { return this.tracker.activeCount; }
	get avgLatency(): number { return this.tracker.avgLatency; }
	get totalServed(): number { return this.tracker.totalServed; }
	get totalTimedOut(): number { return this.tracker.totalTimedOut; }
	get totalDropped(): number { return this.globalDropped; }
	get totalBadLatency(): number { return this.tracker.totalBadLatency; }

	get requestsPerSecond(): number { return this.userManager.rpsMultiplier; }
	set requestsPerSecond(rps: number) { this.userManager.rpsMultiplier = Math.max(0.1, rps); }

	/** Empirically measured request emission rate (req/sec). */
	get currentGeneratedRps(): number { return this.userManager.currentRps; }

	/**
	 * Fresh snapshot of the UserManager-driven user population (id, name,
	 * satisfaction, churn, recent activity) for the internet-box renderer.
	 * Empty for agent-driven scenarios — those users come from the agent
	 * system, which has its own population renderer.
	 */
	getUserPopulation(): UserPopulationMember[] { return this.userManager.getPopulationSnapshot(); }

	/**
	 * Read access to a GameNode instance by its NodeDef id. Used by UI layers
	 * (e.g. NodePopup) that need to inspect richer node state beyond NodeStats —
	 * for example, ServerNode.compute.allTasks for live-dot animation.
	 */
	getGameNode(nodeId: string): GameNode | null {
		return this.gameNodes.get(nodeId) ?? null;
	}

	/**
	 * Fired when a response packet arrives at the internet node — i.e. when
	 * the request initiated by `requestId` has completed its round-trip.
	 * Used by the agent-prototype RequestBridge (Phase C) to resolve the
	 * agent's pending RequestHandle. Set to null to disable.
	 */
	onResponseArrival: ((requestId: string, packet: Packet) => void) | null = null;

	/**
	 * Fired whenever an adapter (per-edge NIC) refuses a packet because its
	 * send or recv buffer is full. The renderer uses this to spawn a
	 * floating "N Drop" bubble at the port. Call site is fire-and-forget;
	 * exceptions in the listener must not break sim ticks.
	 */
	onAdapterDrop: ((edgeId: string, role: 'from' | 'to') => void) | null = null;

	/**
	 * Fired whenever a GameNode itself refuses a packet (queue full, thread
	 * cap exceeded, no matching routing rule, etc.) — i.e. an in-node drop,
	 * distinct from the wire-level adapter drops above. Renderer uses this
	 * to spawn a "Drop" bubble anchored at the node.
	 */
	onNodeDrop: ((nodeId: string) => void) | null = null;

	/**
	 * Fired specifically for ComputeEngine drops (servers only), with the
	 * reason and matched ruleId so the renderer can anchor the bubble at
	 * the actual drop site (queue for `compute_full`, trigger node for
	 * `thread_cap`) instead of the server-box corner.
	 */
	onComputeDropDetail: ((info: { nodeId: string; reason: 'thread_cap' | 'compute_full'; ruleId?: string }) => void) | null = null;

	/**
	 * Fired when a response packet completes its round-trip and arrives at
	 * the internet node — i.e. the user got an answer. The renderer uses
	 * this to spawn a green "200" bubble on the internet node corner.
	 */
	onRequestFulfilled: ((nodeId: string, httpStatus: number) => void) | null = null;

	/**
	 * Fired when a user request gives up waiting (timeout > deadline). The
	 * renderer anchors a "Timeout" bubble at the internet node, since that's
	 * where the user "lives" in this model.
	 */
	onRequestTimeout: ((nodeId: string) => void) | null = null;

	/** Cached internet→server edge id (resolved once). */
	private cachedInternetEdgeId: string | null = null;
	/** Cached internet node id (resolved once). */
	private cachedInternetNodeId: string | null = null;

	private getInternetNodeId(): string | null {
		if (this.cachedInternetNodeId) return this.cachedInternetNodeId;
		const internetNode = this.nodes.find((n) => n.type === 'internet');
		this.cachedInternetNodeId = internetNode?.id ?? null;
		return this.cachedInternetNodeId;
	}

	/** Resolve the outbound edge from the internet node, skipping CDN if any. */
	private getInternetEdgeId(): string | null {
		if (this.cachedInternetEdgeId) return this.cachedInternetEdgeId;
		const internetNode = this.nodes.find((n) => n.type === 'internet');
		if (!internetNode) return null;
		const edge = this.edges.find((e) => {
			if (e.from !== internetNode.id) return false;
			const toNode = this.nodeMap.get(e.to);
			return toNode?.type !== 'cdn';
		}) ?? this.edges.find((e) => e.from === internetNode.id);
		if (!edge) return null;
		this.cachedInternetEdgeId = edge.id;
		return edge.id;
	}

	/**
	 * Public seam for traffic sources (UserManager today, AgentSimulation
	 * tomorrow) to inject a new request packet onto the internet→server edge.
	 *
	 * `meta.userRequestId` will be overwritten with `requestId`. Callers
	 * choose their own id namespace (e.g. `user-N`, `agent-N`). Returns
	 * true if the packet was admitted to the adapter, false if the buffer
	 * was full (the global drop counter is incremented automatically).
	 */
	emitRequest(meta: PacketMeta, requestId: string): boolean {
		const edgeId = this.getInternetEdgeId();
		if (!edgeId) return false;
		const stampedMeta: PacketMeta = { ...meta, userRequestId: requestId };
		const size = getPacketSize(stampedMeta.requestType, stampedMeta.purpose);
		const pkt: Packet = {
			id: `pkt-${requestId}`,
			edgeId,
			progress: 0,
			direction: 'forward',
			size,
			meta: stampedMeta,
		};
		const edgeAdapters = this.adapters.get(edgeId);
		if (!edgeAdapters || !edgeAdapters.from.enqueueSend(pkt)) {
			this.globalDropped++;
			if (edgeAdapters) this.onAdapterDrop?.(edgeId, 'from');
			logEvent('adapter.buffer_full', 'warn', {
				edgeId, role: 'from', requestId, endpoint: stampedMeta.endpoint,
			});
			return false;
		}
		return true;
	}

	/**
	 * Live-tune an edge adapter's bytes/sec speed. Mutates both the running
	 * Adapter (so subsequent ticks use the new budget cap) and the EdgeDef
	 * (so any UI reading from `sim.edges` re-derives the new value).
	 */
	setEdgeAdapterSpeed(edgeId: string, role: 'from' | 'to', speed: number): void {
		const edgeAdapters = this.adapters.get(edgeId);
		if (!edgeAdapters) return;
		(role === 'from' ? edgeAdapters.from : edgeAdapters.to).setSpeed(speed);
		const edge = this.edges.find((e) => e.id === edgeId);
		if (edge) {
			if (role === 'from') edge.fromAdapterSpeed = speed;
			else edge.toAdapterSpeed = speed;
		}
	}

	/**
	 * Live-tune an edge adapter's per-instance buffer cap (packets). Mirrors
	 * setEdgeAdapterSpeed — updates both the running Adapter and the EdgeDef
	 * so the UI re-derives the new value on next read.
	 */
	setEdgeAdapterBuffer(edgeId: string, role: 'from' | 'to', bufferMax: number): void {
		const edgeAdapters = this.adapters.get(edgeId);
		if (!edgeAdapters) return;
		(role === 'from' ? edgeAdapters.from : edgeAdapters.to).setBufferMax(bufferMax);
		const edge = this.edges.find((e) => e.id === edgeId);
		if (edge) {
			if (role === 'from') edge.fromAdapterBufferMax = bufferMax;
			else edge.toAdapterBufferMax = bufferMax;
		}
	}

	// ─── Subsystems ───
	private gameNodes: Map<string, GameNode> = new Map();
	private adapters: Map<string, { from: Adapter; to: Adapter }> = new Map();
	private links: Map<string, Link> = new Map();
	private transport: PacketTransport = new PacketTransport();
	private userManager: UserManager;
	private tracker: RequestTracker = new RequestTracker();
	private stats: StatsCollector = new StatsCollector();

	private gameTime: number = 0;
	private netTickAccumulator: number = 0;
	private globalDropped: number = 0;

	/** Cached lookups for O(1) edge/node access */
	private edgeMap: Map<string, EdgeDef> = new Map();
	private nodeMap: Map<string, NodeDef> = new Map();

	constructor(scenario: ScenarioDef) {
		this.scenario = scenario;

		// Deep copy nodes and edges
		this.nodes = scenario.nodes.map((n) => ({
			...n,
			routingRules: n.routingRules?.map((r) => ({
				...r, match: { ...r.match }, action: { ...r.action },
			})),
		}));
		this.edges = scenario.edges.map((e) => ({ ...e }));

		// Build lookup maps
		for (const n of this.nodes) this.nodeMap.set(n.id, n);
		for (const e of this.edges) this.edgeMap.set(e.id, e);

		// Create game node instances. Wire each node's `onDrop` to fan out
		// to our `onNodeDrop` listener — the bound closure captures `this`
		// once at construction; `node.drop()` checks for null so unbound
		// calls (in tests) are still safe.
		for (const nodeDef of this.nodes) {
			const node = createNode(nodeDef);
			node.onDrop = (id) => this.onNodeDrop?.(id);
			// ServerNode emits richer drop events via onComputeDropDetail.
			// Fan it out to the simulation-level callback so renderers can
			// place bubbles at the actual drop site.
			if ('onComputeDropDetail' in node) {
				(node as { onComputeDropDetail: ((info: { nodeId: string; reason: 'thread_cap' | 'compute_full'; ruleId?: string }) => void) | null })
					.onComputeDropDetail = (info) => this.onComputeDropDetail?.(info);
			}
			this.gameNodes.set(nodeDef.id, node);
		}

		// Create adapters per edge — `Adapter` falls back to ADAPTER_BUFFER_MAX
		// when bufferMax is undefined, so per-edge overrides are opt-in.
		// Create one Link per edge for propagation delay (the cable).
		for (const edge of this.edges) {
			this.adapters.set(edge.id, {
				from: new Adapter(edge.fromAdapterIp, edge.fromAdapterSpeed, edge.fromAdapterBufferMax),
				to: new Adapter(edge.toAdapterIp, edge.toAdapterSpeed, edge.toAdapterBufferMax),
			});
			this.links.set(edge.id, new Link(edge.linkType));
		}

		// Create user manager
		this.userManager = new UserManager(scenario.userProfiles);
		this.userManager.rpsMultiplier = scenario.defaultRps;

		// Init stats
		this.stats.init(this.nodes, this.edges);
	}

	// ─── Main game loop ───

	update(dt: number): void {
		this.gameTime += dt;
		this.tracker.setGameTime(this.gameTime);

		// 1. Users generate requests
		this.spawnRequests(dt);

		// 2. Check timeouts — fan each one out to listeners. The buffer is
		//    reused by the tracker, so don't retain it past this loop.
		const timedOut = this.tracker.checkTimeouts();
		if (timedOut.length > 0) {
			const internetId = this.onRequestTimeout ? this.getInternetNodeId() : null;
			for (let i = 0; i < timedOut.length; i++) {
				// A timeout is the worst outcome — drop the user's mood hard.
				this.userManager.applyOutcome(timedOut[i].userName, false, false);
				if (internetId) this.onRequestTimeout?.(internetId);
			}
		}

		// 3. Move packets along wires (smooth, every frame)
		const arrivedPackets = this.transport.tick(dt, this.links);

		// 4. Deliver arrived packets to destination adapters
		for (const pkt of arrivedPackets) {
			this.deliverToAdapter(pkt);
		}

		// 5. Process node queues (smooth, every frame)
		this.processNodeQueues(dt);

		// 6. Network tick — adapters send/receive (fixed timestep)
		this.netTickAccumulator += dt;
		while (this.netTickAccumulator >= NET_TICK) {
			this.netTickAccumulator -= NET_TICK;
			this.processAdapterTick(NET_TICK);
		}

		// 7. Cleanup old requests
		this.tracker.cleanup();

		// 8. Update stats
		this.stats.update(
			this.gameTime,
			Array.from(this.gameNodes.values()),
			this.edges,
			this.adapters,
			this.transport,
		);

		// Sync global dropped count
		this.globalDropped = 0;
		for (const node of this.gameNodes.values()) {
			this.globalDropped += node.totalDropped;
		}
	}

	// ─── Request spawning ───

	private spawnRequests(dt: number): void {
		// Agent-driven scenarios route their own traffic via Simulation.emitRequest
		// from outside this method. Skip UserManager entirely for them.
		if (this.scenario.agentDriven) return;

		const edgeId = this.getInternetEdgeId();
		if (!edgeId) return;

		const newRequests = this.userManager.tick(dt, this.scenario, this.tracker, edgeId);
		for (const { meta, requestId } of newRequests) {
			this.emitRequest(meta, requestId);
		}
	}

	// ─── Adapter processing (fixed tick) ───

	private processAdapterTick(tickMs: number): void {
		for (const edge of this.edges) {
			const edgeAdapters = this.adapters.get(edge.id);
			if (!edgeAdapters) continue;

			// Send tick — packets go from adapter to wire
			const fromSent = edgeAdapters.from.processSendTick(tickMs);
			for (const pkt of fromSent) this.transport.send(pkt);

			const toSent = edgeAdapters.to.processSendTick(tickMs);
			for (const pkt of toSent) this.transport.send(pkt);

			// Recv tick — packets go from adapter to node processing queue
			const fromRecv = edgeAdapters.from.processRecvTick(tickMs);
			for (const pkt of fromRecv) this.deliverToNodeQueue(edge.from, pkt, edge.id);

			const toRecv = edgeAdapters.to.processRecvTick(tickMs);
			for (const pkt of toRecv) this.deliverToNodeQueue(edge.to, pkt, edge.id);
		}
	}

	// ─── Packet delivery ───

	private deliverToAdapter(pkt: Packet): void {
		const edgeAdapters = this.adapters.get(pkt.edgeId);
		if (!edgeAdapters) return;

		// Forward packets arrive at 'to' adapter, reverse at 'from' adapter
		const role: 'from' | 'to' = pkt.direction === 'forward' ? 'to' : 'from';
		const adapter = role === 'to' ? edgeAdapters.to : edgeAdapters.from;
		if (!adapter.receiveFromWire(pkt)) {
			this.globalDropped++;
			this.onAdapterDrop?.(pkt.edgeId, role);
			logEvent('adapter.buffer_full', 'warn', {
				edgeId: pkt.edgeId, role, purpose: pkt.meta.purpose,
				requestId: pkt.meta.userRequestId, phase: 'recv',
			});
		}
	}

	private deliverToNodeQueue(nodeId: string, pkt: Packet, edgeId: string): void {
		const node = this.gameNodes.get(nodeId);
		if (!node) return;

		// Set sourceEdgeId so nodes know where the packet came from
		pkt.meta.sourceEdgeId = edgeId;

		// Special case: internet node receives responses → fulfill request
		if (node.def.type === 'internet' && pkt.meta.purpose === 'response' && pkt.meta.httpStatus) {
			const req = this.tracker.fulfill(pkt.meta.userRequestId, this.scenario.userProfiles);
			if (req) this.userManager.applyOutcome(req.userName, true, req.latencyAcceptable ?? true);
			// Fan out to anyone listening (Phase C: agent RequestBridge).
			this.onResponseArrival?.(pkt.meta.userRequestId, pkt);
			this.onRequestFulfilled?.(nodeId, pkt.meta.httpStatus);
			return;
		}

		// Release connection pool slot on response arrival at servers
		if (pkt.meta.purpose === 'query_response' || pkt.meta.purpose === 'write_ack') {
			if (node instanceof ServerNode) {
				const edge = this.edgeMap.get(edgeId);
				if (edge) {
					const dbNodeId = edge.from === nodeId ? edge.to : edge.from;
					node.releasePoolSlot(dbNodeId);
				}
			}
		}

		// Server nodes use the ComputeEngine (two-phase model)
		if (node instanceof ServerNode) {
			node.acceptPacket(pkt);
			return;
		}

		// All other nodes use the ProcessingQueue
		const delay = node.getProcessingDelay(pkt);
		if (!node.queue.enqueue(pkt, delay)) {
			node.drop();
		}
	}

	// ─── Node queue processing ───

	private processNodeQueues(dt: number): void {
		for (const [nodeId, node] of this.gameNodes) {
			// Server nodes use the ComputeEngine (two-phase model)
			if (node instanceof ServerNode) {
				const results = node.computeTick(dt, this.edges);
				for (const result of results) {
					this.stats.recordProcessed(nodeId, this.gameTime);
					this.emitPacket(nodeId, result);
				}
				continue;
			}

			// All other nodes use the ProcessingQueue
			const finished = node.queue.tick(dt);

			for (const pkt of finished) {
				node.totalProcessed++;
				this.stats.recordProcessed(nodeId, this.gameTime);

				const results = node.onPacketProcessed(pkt, this.edges);
				for (const result of results) {
					this.emitPacket(nodeId, result);
				}
			}
		}
	}

	private emitPacket(sourceNodeId: string, result: EmitResult): void {
		const edgeAdapters = this.adapters.get(result.edgeId);
		if (!edgeAdapters) return;

		const size = getPacketSize(result.meta.requestType, result.meta.purpose);
		const pkt: Packet = {
			id: `pkt-emit-${this.gameTime}-${Math.random().toString(36).slice(2, 8)}`,
			edgeId: result.edgeId,
			progress: 0,
			direction: result.direction,
			size,
			meta: result.meta,
		};

		// Choose which adapter to send through based on direction
		const role: 'from' | 'to' = result.direction === 'forward' ? 'from' : 'to';
		const adapter = role === 'from' ? edgeAdapters.from : edgeAdapters.to;
		if (!adapter.enqueueSend(pkt)) {
			// Adapter buffer full — drop
			const node = this.gameNodes.get(sourceNodeId);
			if (node) node.drop();
			else this.globalDropped++;
			this.onAdapterDrop?.(result.edgeId, role);
			logEvent('adapter.buffer_full', 'warn', {
				edgeId: result.edgeId, role, sourceNodeId,
				purpose: result.meta.purpose, requestId: result.meta.userRequestId,
				phase: 'emit',
			});
		}
	}

	// ─── Legacy compatibility ───

	getPacketPosition(pkt: Packet): { x: number; y: number } | null {
		const edge = this.edgeMap.get(pkt.edgeId);
		if (!edge) return null;

		const fromNode = this.nodeMap.get(edge.from)!;
		const toNode = this.nodeMap.get(edge.to)!;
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
