import type { Packet, NodeDef, EdgeDef } from '../types';
import { DEFAULT_STORE_BYTES } from '../types';
import { DataStore } from '../store';
import { GameNode, type EmitResult } from './base';

/**
 * Database node — persistent data store with FIFO eviction.
 *
 * Handles two packet purposes:
 *   - write: stores the entry in the DataStore and responds with write_ack
 *   - query: responds with query_response
 *
 * All responses are sent back on the edge the packet arrived from (meta.sourceEdgeId).
 * Tracks written keys so other parts of the system can reference them.
 */
export class DatabaseNode extends GameNode {
	readonly store: DataStore;
	/** All data keys that have been successfully written */
	readonly writtenKeys: Set<string> = new Set();

	constructor(def: NodeDef) {
		super(def);
		const maxBytes = def.maxStoreBytes ?? DEFAULT_STORE_BYTES['database'];
		this.store = new DataStore(maxBytes, 'fifo');
	}

	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;

		if (meta.purpose === 'write' && meta.dataKey) {
			const entrySize = meta.dataSize ?? 4;
			this.store.write(meta.dataKey, entrySize);

			if (!this.writtenKeys.has(meta.dataKey)) {
				this.writtenKeys.add(meta.dataKey);
				// Cap to prevent unbounded growth
				if (this.writtenKeys.size > 500) {
					const first = this.writtenKeys.values().next().value;
					if (first) this.writtenKeys.delete(first);
				}
			}
		}

		// Respond back on the edge the packet arrived from
		const purpose = meta.purpose === 'write' ? 'write_ack' as const : 'query_response' as const;
		const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);

		if (srcEdge) {
			return [this.emitBack(srcEdge, { ...meta, purpose })];
		}

		return [];
	}
}
