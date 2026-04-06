import type { Packet, EdgeDef } from '../types';
import { GameNode, type EmitResult } from './base';

/**
 * CDN node — serves static content immediately.
 *
 * Every request gets a 200 response sent back on the arrival edge.
 * No routing rules or forwarding — the CDN always has the content.
 */
export class CDNNode extends GameNode {
	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;
		const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);

		if (srcEdge) {
			return [this.emitBack(srcEdge, { ...meta, purpose: 'response', httpStatus: 200 })];
		}

		return [];
	}
}
