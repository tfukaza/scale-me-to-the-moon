import type { Packet, NodeDef, EdgeDef, HttpStatus } from '../types';
import { DEFAULT_STORE_BYTES, DATABASE_OP_CYCLES, DEFAULT_DB_SPEED } from '../types';
import { DataStore } from '../store';
import { GameNode, type EmitResult } from './base';
import type { SimEntity } from '../sim-entity';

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
export class DatabaseNode extends GameNode implements SimEntity {
	readonly store: DataStore;
	/** All data keys that have been successfully written */
	readonly writtenKeys: Set<string> = new Set();

	constructor(def: NodeDef) {
		super(def);
		const maxBytes = def.maxStoreBytes ?? DEFAULT_STORE_BYTES['database'];
		this.store = new DataStore(maxBytes, 'fifo');
	}

	// ─── SimEntity ───
	//
	// DatabaseNode is its own compute pool — independent of the
	// server's CPU. `dbSpeed` is the database's private vHz; per-op
	// cycle counts in `DATABASE_OP_CYCLES` make writes cost more than
	// reads. Time emerges as `cycles / dbSpeed` (see memory:
	// feedback_universal_sim_peer).

	get id(): string {
		return this.def.id;
	}

	get capacity(): { kind: 'compute'; vHz: number; coreCount?: number } {
		return { kind: 'compute', vHz: this.def.dbSpeed ?? DEFAULT_DB_SPEED, coreCount: 1 };
	}

	costFor(packet: Packet): number {
		// Specific-key writes go through `DataStore.write` (with
		// possible eviction). Specific-key reads go through `DataStore.read`.
		// Collection reads (no `dataKey`) still cost the read price —
		// the database is doing a (cheap) scan, not nothing.
		if (packet.meta.purpose === 'write') return DATABASE_OP_CYCLES.write;
		return DATABASE_OP_CYCLES.read;
	}

	/**
	 * Override the base class fixed-range processing delay with one
	 * derived from `cycles / vHz`. Higher dbSpeed = faster processing;
	 * write cycles > read cycles → writes take longer for the same
	 * speed.
	 */
	override getProcessingDelay(packet: Packet): number {
		const cycles = this.costFor(packet);
		const vHz = this.capacity.vHz;
		if (vHz <= 0) return 0;
		return (cycles / vHz) * 1000;
	}

	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;
		let httpStatus: HttpStatus | undefined;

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
		} else if (meta.purpose === 'query' && meta.dataKey) {
			// Specific-key lookup. Miss = 404 (parity with embedded loopback).
			// Collection reads (no dataKey) succeed without touching the store.
			if (!this.store.read(meta.dataKey)) {
				httpStatus = 404;
			}
		}

		// Respond back on the edge the packet arrived from
		const purpose = meta.purpose === 'write' ? 'write_ack' as const : 'query_response' as const;
		const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);

		if (srcEdge) {
			const responseMeta = httpStatus !== undefined
				? { ...meta, purpose, httpStatus }
				: { ...meta, purpose };
			return [this.emitBack(srcEdge, responseMeta)];
		}

		return [];
	}
}
