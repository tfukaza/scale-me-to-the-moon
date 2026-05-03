import type { Packet, PacketMeta, NodeDef, EdgeDef } from '../types';
import { ProcessingQueue } from '../queue';
import { PROCESSING_DELAYS } from '../types';

export interface EmitResult {
	edgeId: string;
	direction: 'forward' | 'reverse';
	meta: PacketMeta;
}

export abstract class GameNode {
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
