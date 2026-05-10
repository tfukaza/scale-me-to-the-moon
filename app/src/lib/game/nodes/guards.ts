import type { GameNode } from './base';
import type { DataStore } from '../store';
import type { PipelineWalker } from '../pipeline-walker';

/** Type guard: node has a non-null DataStore (ServerNode with maxStoreBytes, DatabaseNode, CacheNode, etc.) */
export function hasStore(node: GameNode): node is GameNode & { store: DataStore } {
	if (!('store' in node)) return false;
	const store = (node as GameNode & { store: DataStore | null }).store;
	return store !== null;
}

/**
 * Type guard: node has a PipelineWalker (currently only ServerNode —
 * the sole sim source-of-truth for in-server timing).
 */
export function hasWalker(node: GameNode): node is GameNode & { walker: PipelineWalker } {
	return 'walker' in node;
}

/**
 * Type guard: node has a `compute` facade exposing the legacy
 * task-count surface. Backed by walker state. Kept around for
 * `stats.ts` so it can keep reading `node.compute.taskCount` etc.
 */
export function hasCompute(node: GameNode): node is GameNode & {
	compute: {
		taskCount: number;
		activeTaskCount: number;
		suspendedTaskCount: number;
		cpuUtilization: number;
		maxSlots: number;
	};
} {
	return 'compute' in node;
}
