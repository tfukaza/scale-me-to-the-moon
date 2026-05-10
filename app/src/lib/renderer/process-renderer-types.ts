/**
 * Shared data types for the process pipeline canvas.
 *
 * These types describe the *visual graph* of a server's request-handling
 * pipeline (Trigger → Extract → Build → Query → Respond). They live in a
 * separate file from the renderer itself so that pure-logic code (e.g.
 * `process-graph.ts` in the game module) can import them without dragging
 * PixiJS in. The renderer re-exports them for backwards compatibility.
 */

export type ProcessNodeType =
	| 'adapter'
	| 'queue-buffer'
	| 'trigger'
	| 'splitter'
	| 'constructor'
	| 'send'
	| 'event'
	| 'ok'
	| 'relay'
	| 'embedded-db';

export interface ProcessNodeDef {
	id: string;
	x: number;
	y: number;
	type: ProcessNodeType;
	label: string;
	sublabel?: string;
	/** Extra data for rendering (e.g. fields, method, query text) */
	meta?: Record<string, string | string[]>;
}

export type ProcessPort = 'right' | 'top' | 'bottom' | 'left' | `right-${number}` | `left-${number}`;

export interface ProcessConnectionDef {
	from: string;
	to: string;
	fromPort?: 'right' | 'top' | 'bottom' | `right-${number}`;
	toPort?: 'left' | 'top' | 'bottom' | `left-${number}`;
	dotType: 'packet' | 'fields' | 'query' | 'response';
	dashed?: boolean;
}

/**
 * A logical compute segment within a pipeline. Segments are the unit at
 * which the ComputeEngine measures progress: a single segment runs from
 * the trigger (or post-hibernation resume point) up to the next external
 * call (or the end of the pipeline). Embedded-DB pipelines have exactly
 * one segment because the store op is synchronous; external-DB pipelines
 * have N+1 segments separated by hibernation points.
 */
export interface SegmentDef {
	index: number;
	/**
	 * Indices into `PipelineDef.connections` that form this segment's
	 * polyline. The renderer interpolates a dot along the concatenation
	 * of these connections in order, scaled by `progressInSegment`.
	 */
	connectionIndices: number[];
	/**
	 * Optional fan-out bands within the segment. While the live dot is
	 * within a fan-out band's progress range, the renderer also draws sister
	 * dots on the parallel "lane" connections — visualizing the splitter →
	 * constructor field-level fan-out (and recombination at the end of the
	 * band).
	 */
	fanOuts?: FanOutDef[];
	/** Sum of constituent process-node vHz costs. */
	totalCost: number;
}

export interface FanOutDef {
	/**
	 * Position WITHIN this segment's `connectionIndices` list of the spine
	 * connection that triggers the fan-out. The spine connection is the
	 * "main lane"; sister connections are extra parallel paths that the
	 * dot is conceptually traveling on simultaneously.
	 */
	spineConnectionPosition: number;
	/**
	 * Indices into `PipelineDef.connections` of the sister lanes (NOT
	 * including the spine connection — that's already in connectionIndices).
	 */
	sisterConnectionIndices: number[];
}

/**
 * One self-contained pipeline derived from a single routing rule with
 * `match.purpose === 'request'`. Pipelines render as independent rows
 * stacked vertically inside the same canvas.
 */
export interface PipelineDef {
	/** RoutingRule.id of the trigger rule this pipeline was derived from. */
	ruleId: string;
	/** HTTP method + endpoint of the trigger, for live-task lookup. */
	trigger: { httpMethod: string; endpoint: string };
	nodes: ProcessNodeDef[];
	connections: ProcessConnectionDef[];
	segments: SegmentDef[];
}

/**
 * The full visual graph for a server: a set of pipelines plus any nodes
 * that are shared across all of them (e.g., the inbound network adapter).
 *
 * Shared nodes are rendered once. Each pipeline's `connections` may
 * reference a shared node id by string; the renderer resolves the
 * reference against the union of shared nodes + every pipeline's nodes.
 */
export interface ProcessGraph {
	sharedNodes: ProcessNodeDef[];
	/**
	 * Connections rendered once across the whole graph (vs. per-pipeline).
	 * Used for the inbound `adapter → queue` link, since both endpoints are
	 * shared. Per-pipeline connections are still in each `PipelineDef`.
	 */
	sharedConnections?: ProcessConnectionDef[];
	pipelines: PipelineDef[];
}

/**
 * Live state for one in-flight pipeline-walker visitor. The popup pump
 * computes one of these per packet per frame and hands the array to
 * `ProcessRenderer.setLiveTasks(...)` to drive dot positions and link
 * flashes.
 *
 * The visual model:
 *   - When a packet sits on a pipeline **node**, a dot animates
 *     entry → grid slot → exit inside that node, driven by
 *     `elapsedMsOnEntity`. The line connecting two nodes never carries
 *     a traveling dot.
 *   - When a packet sits on a pipeline **link**, the link line flashes
 *     (intra-server IPC is fast — orders of magnitude faster than
 *     network — so we don't traverse it with a dot, we just blink the
 *     wire to communicate "data crossed here").
 */
export interface LiveTaskState {
	taskId: string;
	ruleId: string;
	segmentIndex: number;
	/** 0..1 progress within the current segment (legacy, retained for tests). */
	progressInSegment: number;
	phase: 'parse' | 'waiting' | 'respond';
	/**
	 * Walker entity id this packet currently sits on. Used by the
	 * renderer to look up which node body / link line drives the dot's
	 * position this frame.
	 */
	entityId: string;
	entityKind: 'compute' | 'link' | 'passive';
	/**
	 * Wall-clock ms the packet has spent on its current entity. Drives
	 * fixed-duration entry/exit anim windows on nodes. Independent of
	 * concurrency — same value for the same packet whether the host CPU
	 * has 1 visitor or 100.
	 */
	elapsedMsOnEntity: number;
	/**
	 * Predicted ms remaining on the current entity. Drives the slot →
	 * exit lerp (when remaining < `a`, animate dot toward outgoing
	 * adapter). `null` when unknown — e.g. waiting state, or the host
	 * pool isn't wired (compute parked).
	 */
	predictedRemainingMs: number | null;
	/**
	 * The packet's `meta.purpose` as the walker sees it. Distinct from
	 * the rendering color category — this is the raw simulation-layer
	 * purpose (`request`, `query`, `query_response`, `write_ack`,
	 * `response`, etc.). Used by the renderer to distinguish the db
	 * node's three phases (entry / dispatching / returning).
	 */
	packetPurpose: string;
}
