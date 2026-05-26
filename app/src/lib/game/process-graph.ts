/**
 * Pure derivation of process pipelines from a server's routing rules.
 *
 * One PipelineDef per routing rule whose `match.purpose === 'request'`
 * (or undefined, treated as request by RoutingEngine). The shape of each
 * pipeline depends on what the matching rule does:
 *
 *  - Loopback (action.targetIp === '127.0.0.1', action.purpose ∈ {write, query})
 *    → single-segment Adapter → Trigger → Build → Embedded DB → On Response →
 *      Send Response → Relay loop. No hibernation. Total cost = parseRequest +
 *      embeddedStoreOp + buildResponse.
 *
 *  - External DB (action.purpose ∈ {write, query} to a remote IP)
 *    → two segments separated by the Send Query / Adapter(DB) split point.
 *      Currently rendered as a single segment for visualization purposes;
 *      the segment-2 split will land in a later phase. (Not used by Moonberry
 *      Pi yet.)
 *
 *  - Direct response (action.purpose === 'response', no DB)
 *    → tiny Adapter → Trigger → Send Response → Relay loop. One segment.
 *
 * The output is purely visual: it has zero dependency on PixiJS. Tests live
 * in __tests__/process-graph.test.ts.
 */

import type { NodeDef, EdgeDef } from './types';
import { LOOPBACK_IP } from './routing';
import { COMPUTE_COSTS } from './compute';
import type {
	PipelineDef,
	ProcessNodeDef,
	ProcessConnectionDef,
	ProcessGraph,
	SegmentDef,
	FanOutDef,
} from '../renderer/process-renderer-types';
import {
	columnX, rowsCenterY, layoutFlowRows,
} from '../renderer/visuals/layouts/flow-rows';

/** Stable id for the server-wide compute queue rendered before the trigger column. */
export const SHARED_QUEUE_ID = '__shared__queue';

// Pipeline row math is the framework's `flow-rows` layout strategy
// (see app/src/lib/renderer/framework/layouts/flow-rows.ts). Defaults
// fit 8 stacked pipelines inside the server's pipelines slot at 1:1.

/**
 * Field sets used to populate Extract Fields / Build Query nodes per
 * loopback rule purpose. These are pedagogical defaults — they make the
 * splitter/constructor visualization meaningful for Moonberry Pi without
 * needing the player to configure them. A future iteration can move the
 * field list onto the rule definition itself.
 */
const LOOPBACK_FIELDS: Record<'write' | 'query', string[]> = {
	write: ['title', 'body', 'author', 'thumb'],
	query: ['key'],
};

const LOOPBACK_QUERY_TEMPLATES: Record<'write' | 'query', string> = {
	write: 'INSERT INTO posts',
	query: 'SELECT FROM posts',
};

/**
 * Derive a ProcessGraph for the given server node: one pipeline per
 * request-handling routing rule, plus the single shared compute queue
 * every pipeline's trigger fans out from.
 *
 * The simulation has exactly one network adapter per server (e.g.
 * `10.0.0.2`); the renderer materialises that adapter as the
 * **boundary adapter** on the container's perimeter (spec §2.3) and
 * draws the wire from outside terminating there. Inside the container
 * there is no second adapter — pipelines connect directly to the
 * Queue, and the response leg goes back to the boundary adapter via a
 * renderer-level overlay Link.
 *
 * Returns an empty graph for non-server nodes or servers with no
 * request rules.
 */
export function deriveProcessGraph(node: NodeDef, edges: EdgeDef[]): ProcessGraph {
	if (node.type !== 'server' || !node.routingRules) {
		return { sharedNodes: [], pipelines: [] };
	}

	const requestRules = node.routingRules.filter((r) => {
		const p = r.match.purpose;
		return p === undefined || p === 'request';
	});
	if (requestRules.length === 0) {
		return { sharedNodes: [], pipelines: [] };
	}

	const sharedY = rowsCenterY(requestRules.length);
	// Shared queue — server-wide compute queue. Sole entry point every
	// pipeline fans out from. Positioned at column 1 (column 0 is left
	// empty so the renderer's overlay stub from the boundary adapter
	// has somewhere to land).
	const sharedQueue: ProcessNodeDef = {
		id: SHARED_QUEUE_ID,
		x: columnX(1),
		y: sharedY,
		type: 'queue-buffer',
		label: 'Queue',
		sublabel: 'server-wide',
	};

	const pipelines: PipelineDef[] = [];
	layoutFlowRows(requestRules, (rule, yOffset) => {
		const pipeline = buildPipelineForRule(rule, yOffset, node.id, edges);
		if (pipeline) pipelines.push(pipeline);
	});
	return {
		sharedNodes: [sharedQueue],
		pipelines,
	};
}

/**
 * Does the rule's target IP resolve to a real outgoing edge from the
 * server? When yes, the simulation routes the request out through
 * that edge, hibernating the compute task until the response packet
 * arrives — i.e. the task is **multi-phase** (`parse` → `waiting` →
 * `respond`). When no real edge exists the server falls back to its
 * synchronous embedded store (`handleLoopback`), which is **single-
 * phase** (`parse` only, totalCost covers the whole flow).
 *
 * The process-graph builder uses this to decide whether to declare
 * `phases` metadata on the segment so the renderer can map task
 * progress onto a phase-aware visual range.
 */
function ruleHasExternalDbEdge(
	serverId: string, targetIp: string, edges: EdgeDef[],
): boolean {
	for (const e of edges) {
		if (e.from === serverId && e.toAdapterIp === targetIp) return true;
		if (e.to === serverId && e.fromAdapterIp === targetIp) return true;
	}
	return false;
}

/**
 * @deprecated Use deriveProcessGraph instead. Kept temporarily for callers
 * that want just the pipeline list. Returns the .pipelines portion only —
 * the shared adapter will not appear in the output.
 */
export function derivePipelines(node: NodeDef, edges: EdgeDef[]): PipelineDef[] {
	return deriveProcessGraph(node, edges).pipelines;
}

function buildPipelineForRule(
	rule: NonNullable<NodeDef['routingRules']>[number],
	yOffset: number,
	serverId: string,
	edges: EdgeDef[],
): PipelineDef | null {
	const httpMethod = rule.match.httpMethod ?? 'ANY';
	const endpoint = rule.match.endpoint ?? '*';
	const idPrefix = rule.id;

	const isLoopback = rule.action.targetIp === LOOPBACK_IP;
	const purpose = rule.action.purpose;
	const storeOpPurpose = purpose === 'write' || purpose === 'query' ? purpose : null;

	if (isLoopback && storeOpPurpose) {
		// If a real edge exists for the loopback IP (e.g. Moonberry Pi's
		// `e-server-db` to a SQLite node), the simulation actually
		// routes the request out and the task hibernates — multi-phase
		// even though the visual shape is "loopback". Pass the flag
		// down so `buildLoopbackPipeline` can declare phase ranges.
		const multiPhase = ruleHasExternalDbEdge(serverId, rule.action.targetIp, edges);
		return buildLoopbackPipeline(
			rule.id, idPrefix, httpMethod, endpoint, storeOpPurpose, yOffset, multiPhase,
		);
	}

	if (purpose === 'response') {
		return buildDirectResponsePipeline(rule.id, idPrefix, httpMethod, endpoint, yOffset);
	}

	if (storeOpPurpose) {
		return buildExternalDbPipeline(
			rule.id, idPrefix, httpMethod, endpoint, storeOpPurpose, rule.action.targetIp, yOffset,
		);
	}

	return null;
}

// ─── Pipeline builders ───

function buildLoopbackPipeline(
	ruleId: string,
	prefix: string,
	httpMethod: string,
	endpoint: string,
	storePurpose: 'write' | 'query',
	yOffset: number,
	multiPhase: boolean,
): PipelineDef {
	// Layout (left → right): queue (shared) → trigger (with per-field
	// output ports) → embedded-db (absorbs Build Query template + the
	// post-DB On Response sublabel) → send-ok. The response leg back
	// to the boundary adapter is rendered as an overlay Link by the
	// GameRenderer (not part of this graph).
	const fields = LOOPBACK_FIELDS[storePurpose];
	const queryTemplate = LOOPBACK_QUERY_TEMPLATES[storePurpose];
	const ackPurpose = storePurpose === 'write' ? 'write_ack' : 'query_response';

	const trigger: ProcessNodeDef = {
		id: `${prefix}__trigger`, x: columnX(2), y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint, fields },
	};
	const embeddedDb: ProcessNodeDef = {
		id: `${prefix}__embedded-db`, x: columnX(4), y: yOffset,
		type: 'embedded-db',
		label: storePurpose === 'write' ? 'Write' : 'Read',
		sublabel: ackPurpose,
		meta: { fields, query: queryTemplate },
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: columnX(6), y: yOffset,
		type: 'ok', label: 'Send 200 OK',
		sublabel: '→ original sender',
	};

	const nodes: ProcessNodeDef[] = [trigger, embeddedDb, sendOk];

	const connections: ProcessConnectionDef[] = [];

	connections.push({ from: SHARED_QUEUE_ID, to: trigger.id, dotType: 'packet' }); // 0

	const firstFieldConnIdx = connections.length;                                    // 1
	for (let i = 0; i < fields.length; i++) {
		connections.push({
			from: trigger.id, to: embeddedDb.id,
			dotType: 'fields',
			fromPort: `right-${i}`,
			toPort: `left-${i}`,
		});
	}

	const dbToOkIdx = connections.length;
	connections.push({ from: embeddedDb.id, to: sendOk.id, dotType: 'response' });

	// Two compute segments per request when the DB is reached over a
	// real edge (Moonberry Pi):
	//   segment 0 (parse, trigger→db)        cost = parseRequest        = 4
	//   segment 1 (respond, db→ok)           cost = processDbResponse +
	//                                              buildResponse        = 4
	// The two segments compete for vHz separately — segment 0 finishes,
	// the task hibernates while the DB hop happens off-CPU, then a fresh
	// task is resumed for segment 1. The queue→trigger wire is NOT in
	// any segment; it represents queue residency, not compute work.
	//
	// When the rule falls back to the synchronous handleLoopback path
	// (no real edge), the whole flow collapses into segment 0 and
	// segment 1 doesn't exist on the server — embedded store + response
	// synthesis happen inline.
	const sisterConnectionIndices: number[] = [];
	for (let i = 1; i < fields.length; i++) {
		sisterConnectionIndices.push(firstFieldConnIdx + i);
	}
	const parseFanOuts: FanOutDef[] = sisterConnectionIndices.length > 0
		? [{ spineConnectionPosition: 0, sisterConnectionIndices }]
		: [];

	const segments: SegmentDef[] = multiPhase
		? [
			{
				index: 0,
				connectionIndices: [firstFieldConnIdx],
				fanOuts: parseFanOuts,
				totalCost: COMPUTE_COSTS.parseRequest,
			},
			{
				index: 1,
				connectionIndices: [dbToOkIdx],
				totalCost: COMPUTE_COSTS.processDbResponse + COMPUTE_COSTS.buildResponse,
			},
		]
		: [
			{
				index: 0,
				connectionIndices: [firstFieldConnIdx, dbToOkIdx],
				fanOuts: parseFanOuts,
				totalCost: COMPUTE_COSTS.parseRequest,
			},
		];

	return {
		ruleId,
		trigger: { httpMethod, endpoint },
		nodes,
		connections,
		segments,
	};
}

function buildDirectResponsePipeline(
	ruleId: string,
	prefix: string,
	httpMethod: string,
	endpoint: string,
	yOffset: number,
): PipelineDef {
	const trigger: ProcessNodeDef = {
		id: `${prefix}__trigger`, x: columnX(1), y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint },
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: columnX(2), y: yOffset,
		type: 'ok', label: 'Send 200 OK', sublabel: '→ original sender',
	};

	const nodes = [trigger, sendOk];
	const connections: ProcessConnectionDef[] = [
		{ from: SHARED_QUEUE_ID, to: trigger.id, dotType: 'packet' },
		{ from: trigger.id,      to: sendOk.id,  dotType: 'response' },
	];

	const segments: SegmentDef[] = [
		{
			index: 0,
			connectionIndices: [0, 1],
			totalCost: COMPUTE_COSTS.parseRequest + COMPUTE_COSTS.buildResponse,
		},
	];

	return { ruleId, trigger: { httpMethod, endpoint }, nodes, connections, segments };
}

function buildExternalDbPipeline(
	ruleId: string,
	prefix: string,
	httpMethod: string,
	endpoint: string,
	storePurpose: 'write' | 'query',
	dbIp: string,
	yOffset: number,
): PipelineDef {
	// Single-segment placeholder for the external-DB pipeline shape. A future
	// phase will split this into two segments around the hibernation point at
	// the DB adapter. For now, this is a reasonable visualization.
	const trigger: ProcessNodeDef = {
		id: `${prefix}__trigger`, x: columnX(1), y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint },
	};
	const sendQuery: ProcessNodeDef = {
		id: `${prefix}__send-query`, x: columnX(2), y: yOffset,
		type: 'send', label: storePurpose === 'write' ? 'Write DB' : 'Query DB', sublabel: dbIp,
	};
	const onResponse: ProcessNodeDef = {
		id: `${prefix}__on-response`, x: columnX(3), y: yOffset,
		type: 'event', label: 'On Response',
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: columnX(4), y: yOffset,
		type: 'ok', label: 'Send 200 OK',
	};

	const nodes = [trigger, sendQuery, onResponse, sendOk];
	const connections: ProcessConnectionDef[] = [
		{ from: SHARED_QUEUE_ID, to: trigger.id,    dotType: 'packet' },
		{ from: trigger.id,      to: sendQuery.id,  dotType: 'packet' },
		{ from: sendQuery.id,    to: onResponse.id, dotType: 'query', dashed: true },
		{ from: onResponse.id,   to: sendOk.id,     dotType: 'response' },
	];

	const segments: SegmentDef[] = [
		{
			index: 0,
			connectionIndices: [0, 1, 2, 3],
			totalCost:
				COMPUTE_COSTS.parseRequest +
				COMPUTE_COSTS.serializeQuery +
				COMPUTE_COSTS.processDbResponse +
				COMPUTE_COSTS.buildResponse,
		},
	];

	return { ruleId, trigger: { httpMethod, endpoint }, nodes, connections, segments };
}

// ─── Internal helpers ───

function labelForNode(nodeId: string): string {
	if (nodeId === 'internet') return 'Internet';
	// Capitalize and replace underscores; defaults are good enough for adapter sublabels.
	return nodeId.charAt(0).toUpperCase() + nodeId.slice(1).replace(/[-_]/g, ' ');
}
