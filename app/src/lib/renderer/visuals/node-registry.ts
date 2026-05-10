import type { NodeType } from '../../game/types';
import type { SlotSpec } from './slots';

/**
 * Per-NodeType visual schema. Replaces the scattered config that used to
 * live as inline switches in renderer.ts (sizes, header presence, layout
 * flavor) with one declarative registry entry per node type.
 *
 * Phase 5.1 introduces this for layout dispatch: GameRenderer asks the
 * registry whether a type is `'simple'` or `'container'` and uses
 * `slots` to lay out the container interior.
 *
 * Future phases extend this with `decorations`, `ports`, and a per-type
 * update function — at which point `defineNode` becomes the full
 * factory the design doc envisions.
 */
export type NodeLayout = 'simple' | 'container';
export type HeaderStyle = 'normal' | 'compact' | 'none';

export interface NodeSchema {
	layout: NodeLayout;
	/** Default size if the scenario doesn't override via `containerSize`. */
	defaultSize?: { width: number; height: number };
	header?: HeaderStyle;
	/** Container interiors only: named slot regions for the layout solver. */
	slots?: Record<string, SlotSpec>;
}

const REGISTRY: Map<NodeType, NodeSchema> = new Map();

/**
 * Register the schema for a NodeType. Idempotent — calling with the same
 * type twice replaces the prior entry. Module-load registration via
 * `built-in-nodes.ts`; runtime registration is allowed (e.g. for tests).
 */
export function defineNode(type: NodeType, schema: NodeSchema): void {
	REGISTRY.set(type, schema);
}

/** Look up a node's schema, or undefined if no entry exists. */
export function getNodeSchema(type: NodeType): NodeSchema | undefined {
	return REGISTRY.get(type);
}

/** True when a schema is registered for this type. */
export function hasNodeSchema(type: NodeType): boolean {
	return REGISTRY.has(type);
}

/**
 * Fallback used by the renderer when a NodeType has no registered
 * schema. Mirrors today's hardcoded behavior (160×120 simple node).
 */
export const FALLBACK_SIMPLE_SCHEMA: NodeSchema = {
	layout: 'simple',
	defaultSize: { width: 160, height: 120 },
	header: 'none',
};
