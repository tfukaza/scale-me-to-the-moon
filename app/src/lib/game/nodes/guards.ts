import type { GameNode } from './base';
import type { DataStore } from '../store';
import type { ComputeEngine } from '../compute';
import type { PipelineWalker } from '../pipeline-walker';

/** Type guard: node has a non-null DataStore (ServerNode with maxStoreBytes, DatabaseNode, CacheNode, etc.) */
export function hasStore(node: GameNode): node is GameNode & { store: DataStore } {
	if (!('store' in node)) return false;
	const store = (node as GameNode & { store: DataStore | null }).store;
	return store !== null;
}

/** Type guard: node has a ComputeEngine (currently only ServerNode). */
export function hasCompute(node: GameNode): node is GameNode & { compute: ComputeEngine } {
	return 'compute' in node;
}

/** Type guard: node has a PipelineWalker (currently only ServerNode). */
export function hasWalker(node: GameNode): node is GameNode & { walker: PipelineWalker } {
	return 'walker' in node;
}
