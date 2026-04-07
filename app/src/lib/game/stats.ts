import type { NodeDef, EdgeDef, NodeStats, EdgeStats } from './types';
import { DEFAULT_STORE_BYTES } from './types';
import type { GameNode } from './nodes/base';
import type { DataStore } from './store';
import type { ComputeEngine } from './compute';
import { Adapter } from './adapter';
import { PacketTransport } from './transport';

/** Type guard: node has a data store */
function hasStore(node: GameNode): node is GameNode & { store: DataStore } {
	return 'store' in node && (node as any).store !== null;
}

/** Type guard: node has a compute engine */
function hasCompute(node: GameNode): node is GameNode & { compute: ComputeEngine } {
	return 'compute' in node;
}

/** Type guard: node has cache hit/miss tracking */
function hasCacheStats(node: GameNode): node is GameNode & { hitCount: number; missCount: number } {
	return 'hitCount' in node && 'missCount' in node;
}

/**
 * StatsCollector aggregates per-node and per-edge statistics
 * for display in the HUD and side panels.
 */
export class StatsCollector {
	nodeStats: Map<string, NodeStats> = new Map();
	edgeStats: Map<string, EdgeStats> = new Map();

	/** Rolling throughput windows per node */
	private processedTimestamps: Map<string, number[]> = new Map();

	init(nodes: NodeDef[], edges: EdgeDef[]): void {
		for (const node of nodes) {
			this.nodeStats.set(node.id, {
				queueDepth: 0,
				maxQueue: node.maxQueueSize,
				totalProcessed: 0,
				totalDropped: 0,
				throughput: 0,
				storeUsedBytes: 0,
				storeMaxBytes: node.maxStoreBytes ?? DEFAULT_STORE_BYTES[node.type] ?? 0,
				storeEntryCount: 0,
				cacheHitRate: 0,
				activeConnections: 0,
				maxConnectionsLimit: node.maxConnections ?? 0,
				cpuThreadCount: node.cpuThreads ?? 0,
				cpuUtilization: 0,
				cpuSpeedVHz: node.cpuSpeed ?? 0,
				activeCoroutines: 0,
				suspendedCoroutines: 0,
			});
			this.processedTimestamps.set(node.id, []);
		}

		for (const edge of edges) {
			this.edgeStats.set(edge.id, {
				effectiveBandwidth: Math.min(edge.fromAdapterSpeed, edge.toAdapterSpeed),
				packetsInTransit: 0,
				bytesInTransit: 0,
				fromSendDepth: 0,
				fromRecvDepth: 0,
				toSendDepth: 0,
				toRecvDepth: 0,
				fromAdapterSpeed: edge.fromAdapterSpeed,
				toAdapterSpeed: edge.toAdapterSpeed,
			});
		}
	}

	/** Record a processed packet for throughput calculation */
	recordProcessed(nodeId: string, gameTime: number): void {
		const timestamps = this.processedTimestamps.get(nodeId);
		if (timestamps) timestamps.push(gameTime);
	}

	/** Update all stats from current game state */
	update(
		gameTime: number,
		nodes: GameNode[],
		edges: EdgeDef[],
		adapters: Map<string, { from: Adapter; to: Adapter }>,
		transport: PacketTransport,
	): void {
		const window = 3000;

		for (const node of nodes) {
			const nodeId = node.def.id;
			const stats = this.nodeStats.get(nodeId);
			if (!stats) continue;

			// Servers use ComputeEngine instead of ProcessingQueue
			stats.queueDepth = hasCompute(node) ? node.compute.taskCount : node.queue.depth;
			stats.maxQueue = node.def.maxQueueSize;
			stats.totalProcessed = node.totalProcessed;
			stats.totalDropped = node.totalDropped;

			// Throughput
			const timestamps = this.processedTimestamps.get(nodeId);
			if (timestamps) {
				const cutoff = gameTime - window;
				// Count valid entries without splicing (avoid O(n) shift)
				let validStart = 0;
				while (validStart < timestamps.length && timestamps[validStart] < cutoff) validStart++;
				// Compact only occasionally (when >50% is stale) to amortize cost
				if (validStart > timestamps.length / 2) {
					timestamps.splice(0, validStart);
					validStart = 0;
				}
				stats.throughput = ((timestamps.length - validStart) / window) * 1000;
			}

			// Store stats (if node has a data store)
			if (hasStore(node)) {
				stats.storeUsedBytes = node.store.usedBytes;
				stats.storeEntryCount = node.store.entryCount;
				stats.storeMaxBytes = node.store.maxBytes;
			}

			// Cache stats
			if (hasCacheStats(node)) {
				const total = node.hitCount + node.missCount;
				stats.cacheHitRate = total > 0 ? node.hitCount / total : 0;
			}

			// Connection stats
			stats.activeConnections = node.queue.activeCount;
			stats.maxConnectionsLimit = node.def.maxConnections ?? 0;
			stats.cpuThreadCount = node.def.cpuThreads ?? 0;
			stats.cpuSpeedVHz = node.def.cpuSpeed ?? 0;

			// Compute engine stats (for server nodes)
			if (hasCompute(node)) {
				stats.cpuUtilization = node.compute.cpuUtilization;
				stats.activeCoroutines = node.compute.activeTaskCount;
				stats.suspendedCoroutines = node.compute.suspendedTaskCount;
			}
		}

		// Edge stats — single pass over in-flight packets
		const edgePacketCounts = new Map<string, number>();
		const edgeByteCounts = new Map<string, number>();
		for (const pkt of transport.inFlightPackets) {
			edgePacketCounts.set(pkt.edgeId, (edgePacketCounts.get(pkt.edgeId) ?? 0) + 1);
			edgeByteCounts.set(pkt.edgeId, (edgeByteCounts.get(pkt.edgeId) ?? 0) + pkt.size);
		}

		for (const edge of edges) {
			const edgeAdapters = adapters.get(edge.id);
			const eStats = this.edgeStats.get(edge.id);
			if (!eStats) continue;

			eStats.packetsInTransit = edgePacketCounts.get(edge.id) ?? 0;
			eStats.bytesInTransit = edgeByteCounts.get(edge.id) ?? 0;
			eStats.effectiveBandwidth = Math.min(edge.fromAdapterSpeed, edge.toAdapterSpeed);

			if (edgeAdapters) {
				eStats.fromSendDepth = edgeAdapters.from.sendBufferDepth;
				eStats.fromRecvDepth = edgeAdapters.from.recvBufferDepth;
				eStats.toSendDepth = edgeAdapters.to.sendBufferDepth;
				eStats.toRecvDepth = edgeAdapters.to.recvBufferDepth;
			}
		}
	}
}
