import type { Packet, NodeDef, EdgeDef } from '../types';
import { DEFAULT_STORE_BYTES } from '../types';
import { DataStore } from '../store';
import { GameNode, type EmitResult } from './base';

/**
 * Cache node — fast data store with LRU eviction.
 *
 * Handles two packet purposes:
 *   - query: check the store. On hit, respond with query_response back on the
 *     arrival edge. On miss, forward to the first outgoing edge (database).
 *   - query_response: cache the entry from the DB response, then forward the
 *     response back toward the original caller.
 *
 * Tracks hit/miss counts for cache hit rate stats.
 */
export class CacheNode extends GameNode {
	readonly store: DataStore;
	hits: number = 0;
	misses: number = 0;

	constructor(def: NodeDef) {
		super(def);
		const maxBytes = def.maxStoreBytes ?? DEFAULT_STORE_BYTES['cache'];
		this.store = new DataStore(maxBytes, 'lru');
	}

	get hitRate(): number {
		const total = this.hits + this.misses;
		return total > 0 ? this.hits / total : 0;
	}

	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;

		if (meta.purpose === 'query') {
			return this.handleQuery(packet, edges);
		}

		if (meta.purpose === 'query_response') {
			return this.handleQueryResponse(packet, edges);
		}

		// Unknown purpose — drop
		this.drop();
		return [];
	}

	private handleQuery(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;
		const entry = meta.dataKey ? this.store.read(meta.dataKey) : undefined;

		if (entry) {
			// Cache hit — respond back on the arrival edge
			this.hits++;
			const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);
			if (srcEdge) {
				return [this.emitBack(srcEdge, { ...meta, purpose: 'query_response' })];
			}
		} else {
			// Cache miss — forward to first outgoing edge (database)
			this.misses++;
			const outEdge = this.findOutgoingEdge(edges);
			if (outEdge) {
				return [this.emitForward(outEdge, { ...meta })];
			}
		}

		return [];
	}

	private handleQueryResponse(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;

		// Cache the entry from the DB response
		if (meta.dataKey) {
			const entrySize = meta.dataSize ?? 4;
			if (!this.store.has(meta.dataKey)) {
				this.store.write(meta.dataKey, entrySize);
			}
		}

		// Forward back to the original caller.
		// sourceEdgeId here is the DB->cache edge, but we need the caller->cache edge.
		const callerEdge = this.findReturnEdge(edges, meta.sourceEdgeId);
		if (callerEdge) {
			return [this.emitBack(callerEdge, { ...meta })];
		}

		return [];
	}
}
