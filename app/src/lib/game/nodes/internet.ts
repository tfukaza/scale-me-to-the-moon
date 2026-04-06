import type { Packet, EdgeDef } from '../types';
import { GameNode, type EmitResult } from './base';

/**
 * Internet node — terminal endpoint for user traffic.
 * Packets arriving here with purpose 'response' fulfill user requests.
 * This node never emits packets of its own; emission is handled by the
 * Simulation layer when it detects a response arriving at the internet.
 */
export class InternetNode extends GameNode {
	onPacketProcessed(_packet: Packet, _edges: EdgeDef[]): EmitResult[] {
		// Internet is a terminal node — it never emits.
		// Response fulfillment is handled by the Simulation before packets
		// reach the processing queue.
		return [];
	}
}
