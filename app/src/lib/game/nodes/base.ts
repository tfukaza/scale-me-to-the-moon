import type { Packet, PacketMeta, NodeDef, EdgeDef } from '../types';
import { ProcessingQueue } from '../queue';
import { PROCESSING_DELAYS } from '../types';
import type { SimEntity, Capacity } from '../sim-entity';

export interface EmitResult {
	edgeId: string;
	direction: 'forward' | 'reverse';
	meta: PacketMeta;
}

/**
 * Every game node implements `SimEntity` — the universal sim-peer
 * shape. Default capacity is `passive` (no compute pool, just queue/
 * admission) and default `costFor` returns 0 (no per-op cycles).
 * Subclasses override to declare their own vHz or op-typed costs:
 *
 * - `DatabaseNode` → `{ kind: 'compute', vHz: dbSpeed }`, `costFor`
 *   returns more cycles for write than read.
 * - `ServerNode` → currently still routes through `ComputeEngine`; the
 *   universal hookup lands when the walker fully replaces the cycle
 *   burner.
 * - Gateway / firewall / loadbalancer / cache / cdn / worker / queue /
 *   internet → passive defaults today; can override as their
 *   simulation models tighten up.
 *
 * See memory: feedback_universal_sim_peer.
 */
export abstract class GameNode implements SimEntity {
	readonly def: NodeDef;
	readonly queue: ProcessingQueue;

	// Stats
	totalProcessed: number = 0;
	totalDropped: number = 0;

	/**
	 * Fired whenever this node refuses a packet (queue full, thread cap, no
	 * matching rule, etc.). The sim wires this so the renderer can spawn a
	 * floating bubble at the node. Set to null to disable.
	 */
	onDrop: ((nodeId: string) => void) | null = null;

	constructor(def: NodeDef) {
		this.def = def;
		this.queue = new ProcessingQueue(
			def.maxQueueSize,
			def.maxConnections,
			def.cpuThreads,
		);
	}

	/** Get the processing delay for a packet arriving at this node */
	getProcessingDelay(packet: Packet): number {
		const delay = PROCESSING_DELAYS[this.def.type];
		if (!delay) return 0;
		return delay.min + Math.random() * (delay.max - delay.min);
	}

	// ─── SimEntity ───
	//
	// Default implementation: every node is its own SimEntity with a
	// `passive` capacity (no compute pool) and zero `costFor`. Compute-
	// bound subclasses (e.g. `DatabaseNode`) override these to declare
	// their own vHz and op-typed costs. The presence of these members
	// on the base class is what makes the architecture universal —
	// every visual entity has a sim peer with the same shape.

	get id(): string {
		return this.def.id;
	}

	get capacity(): Capacity {
		return { kind: 'passive' };
	}

	costFor(_packet: Packet): number {
		return 0;
	}

	/** Called when a packet finishes processing. Returns emit results. */
	abstract onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[];

	/** Convenience: increment drop counter + notify any listener. */
	drop(): void {
		this.totalDropped++;
		this.onDrop?.(this.def.id);
	}

	// ─── Edge lookup helpers (shared by all node types) ───

	/** Find the edge this packet arrived on (using sourceEdgeId, or first incoming edge as fallback) */
	protected findArrivalEdge(edges: EdgeDef[], sourceEdgeId?: string): EdgeDef | undefined {
		if (sourceEdgeId) return edges.find((e) => e.id === sourceEdgeId);
		return edges.find((e) => e.to === this.def.id);
	}

	/** Find the edge to send responses back on (an incoming edge that ISN'T the source edge) */
	protected findReturnEdge(edges: EdgeDef[], sourceEdgeId?: string): EdgeDef | undefined {
		return edges.find((e) => e.to === this.def.id && e.id !== sourceEdgeId)
			?? edges.find((e) => e.to === this.def.id);
	}

	/** Find the first outgoing edge from this node */
	protected findOutgoingEdge(edges: EdgeDef[]): EdgeDef | undefined {
		return edges.find((e) => e.from === this.def.id);
	}

	/** Create an emit result for sending a response back on the arrival edge */
	protected emitBack(edge: EdgeDef, meta: PacketMeta): EmitResult {
		return { edgeId: edge.id, direction: 'reverse' as const, meta };
	}

	/** Create an emit result for forwarding on the first outgoing edge */
	protected emitForward(edge: EdgeDef, meta: PacketMeta): EmitResult {
		return { edgeId: edge.id, direction: 'forward' as const, meta };
	}
}
