import type {
	Packet, PacketMeta, NodeDef, EdgeDef, NodeStats, EdgeStats,
	ScenarioDef,
} from './types';
import { PROCESSING_DELAYS, getPacketSize } from './types';
import { Adapter } from './adapter';
import { PacketTransport } from './transport';
import { UserManager } from './users';
import { RequestTracker } from './requests';
import { StatsCollector } from './stats';
import { GameNode, type EmitResult } from './nodes/base';
import { ServerNode } from './nodes/server';
import { createNode } from './nodes/index';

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

	// ─── Subsystems ───
	private gameNodes: Map<string, GameNode> = new Map();
	private adapters: Map<string, { from: Adapter; to: Adapter }> = new Map();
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

		// Create game node instances
		for (const nodeDef of this.nodes) {
			const node = createNode(nodeDef);
			this.gameNodes.set(nodeDef.id, node);
		}

		// Create adapters per edge
		for (const edge of this.edges) {
			this.adapters.set(edge.id, {
				from: new Adapter(edge.fromAdapterIp, edge.fromAdapterSpeed),
				to: new Adapter(edge.toAdapterIp, edge.toAdapterSpeed),
			});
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

		// 2. Check timeouts
		this.tracker.checkTimeouts();

		// 3. Move packets along wires (smooth, every frame)
		const arrivedPackets = this.transport.tick(dt, this.edges);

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
		// Find the edge from internet (skip CDN)
		const internetNode = this.nodes.find((n) => n.type === 'internet');
		if (!internetNode) return;
		const internetEdge = this.edges.find((e) => {
			if (e.from !== internetNode.id) return false;
			const toNode = this.nodes.find((n) => n.id === e.to);
			return toNode?.type !== 'cdn';
		}) ?? this.edges.find((e) => e.from === internetNode.id);
		if (!internetEdge) return;

		const newRequests = this.userManager.tick(dt, this.scenario, this.tracker, internetEdge.id);

		for (const { meta, requestId } of newRequests) {
			const size = getPacketSize(meta.requestType, meta.purpose);
			const pkt: Packet = {
				id: `pkt-${requestId}`,
				edgeId: internetEdge.id,
				progress: 0,
				direction: 'forward',
				size,
				meta,
			};

			// Enqueue to internet's send adapter
			const edgeAdapters = this.adapters.get(internetEdge.id);
			if (edgeAdapters && !edgeAdapters.from.enqueueSend(pkt)) {
				// Buffer full — drop
				this.globalDropped++;
			}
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
		const adapter = pkt.direction === 'forward' ? edgeAdapters.to : edgeAdapters.from;
		if (!adapter.receiveFromWire(pkt)) {
			this.globalDropped++;
		}
	}

	private deliverToNodeQueue(nodeId: string, pkt: Packet, edgeId: string): void {
		const node = this.gameNodes.get(nodeId);
		if (!node) return;

		// Set sourceEdgeId so nodes know where the packet came from
		pkt.meta.sourceEdgeId = edgeId;

		// Special case: internet node receives responses → fulfill request
		if (node.def.type === 'internet' && pkt.meta.purpose === 'response' && pkt.meta.httpStatus) {
			this.tracker.fulfill(pkt.meta.userRequestId, this.scenario.userProfiles);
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
		const adapter = result.direction === 'forward' ? edgeAdapters.from : edgeAdapters.to;
		if (!adapter.enqueueSend(pkt)) {
			// Adapter buffer full — drop
			const node = this.gameNodes.get(sourceNodeId);
			if (node) node.drop();
			else this.globalDropped++;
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
