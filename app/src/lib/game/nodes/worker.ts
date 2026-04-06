import type { Packet, EdgeDef } from '../types';
import { GameNode, type EmitResult } from './base';

/**
 * Worker node — fire-and-forget processor.
 *
 * Consumes packets (e.g. notification jobs from a message queue)
 * and produces no output. The packet is silently discarded after processing.
 */
export class WorkerNode extends GameNode {
	onPacketProcessed(_packet: Packet, _edges: EdgeDef[]): EmitResult[] {
		// Fire and forget — process and discard. No response.
		return [];
	}
}
