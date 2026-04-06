import type { Packet, EdgeDef } from '../types';
import { GameNode, type EmitResult } from './base';

/**
 * Message queue node — accepts writes and fans out to workers.
 *
 * On write:
 *   1. Sends write_ack back on the arrival edge (acknowledges receipt to sender).
 *   2. Forwards the original packet to the first outgoing edge (worker).
 *
 * All other packet purposes are dropped.
 */
export class QueueMsgNode extends GameNode {
	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;

		if (meta.purpose === 'write') {
			const results: EmitResult[] = [];

			// 1. Ack back to sender on the arrival edge
			const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);
			if (srcEdge) {
				results.push(this.emitBack(srcEdge, { ...meta, purpose: 'write_ack' }));
			}

			// 2. Forward to worker (first outgoing edge)
			const outEdge = this.findOutgoingEdge(edges);
			if (outEdge) {
				results.push(this.emitForward(outEdge, { ...meta }));
			}

			return results;
		}

		// Unknown purpose — drop
		this.drop();
		return [];
	}
}
