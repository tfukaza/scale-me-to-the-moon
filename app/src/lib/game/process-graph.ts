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

/** Stable id for the inbound network adapter shared across all pipelines. */
export const SHARED_ADAPTER_ID = '__shared__adapter-in';
/** Stable id for the server-wide compute queue rendered between adapter and triggers. */
export const SHARED_QUEUE_ID = '__shared__queue';

// Layout tuned for the inline server-container view: 8 pipelines must fit
// vertically inside the server box's interior with enough room for nodes
// and the relay-loop node beneath each trigger. Tightening ROW_HEIGHT here
// directly improves the inline readability since the auto-fit scale becomes
// closer to 1:1.
const ROW_HEIGHT = 80;
const X_START = 80;
// Pipelines now have one extra column (the shared queue between adapter and
// triggers), so X_SPACING is tightened to keep the full chain inside the
// server box's interior. 7 columns × 110 + 2×80 padding ≈ 930, fits 1080.
const X_SPACING = 110;
const RELAY_DY = 40;
const ROW_TOP = 60;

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
 * Derive a ProcessGraph for the given server node: one pipeline per request-
 * handling routing rule, plus a single shared inbound adapter that every
 * pipeline's trigger connects to (and every relay returns to).
 *
 * The shared adapter is positioned vertically centered between the pipeline
 * rows so connections fan out symmetrically.
 *
 * Returns an empty graph for non-server nodes or servers with no request rules.
 */
export function deriveProcessGraph(node: NodeDef, edges: EdgeDef[]): ProcessGraph {
	if (node.type !== 'server' || !node.routingRules) {
		return { sharedNodes: [], pipelines: [] };
	}

	// Inbound edge — the edge whose `to` side is this server. Used to label
	// the shared adapter.
	const inboundEdge = edges.find((e) => e.to === node.id);
	const inboundAdapterIp = inboundEdge?.toAdapterIp ?? '?';
	const inboundPeerLabel = inboundEdge ? labelForNode(inboundEdge.from) : 'Client';

	const requestRules = node.routingRules.filter((r) => {
		const p = r.match.purpose;
		return p === undefined || p === 'request';
	});
	if (requestRules.length === 0) {
		return { sharedNodes: [], pipelines: [] };
	}

	// Place the shared adapter vertically centered relative to the pipeline rows.
	const sharedY = ROW_TOP + ((requestRules.length - 1) * ROW_HEIGHT) / 2;
	const sharedAdapter: ProcessNodeDef = {
		id: SHARED_ADAPTER_ID,
		x: X_START,
		y: sharedY,
		type: 'adapter',
		label: inboundAdapterIp,
		sublabel: inboundPeerLabel,
		meta: { arrow: '↔' },
	};
	// Shared queue — server-wide compute queue rendered as a single node
	// between the adapter and the column of triggers. All pipelines fan out
	// from here. Eventually optional (player can wire adapter → trigger
	// directly to skip queueing); the queued path is the recommended default.
	const sharedQueue: ProcessNodeDef = {
		id: SHARED_QUEUE_ID,
		x: X_START + X_SPACING,
		y: sharedY,
		type: 'queue-buffer',
		label: 'Queue',
		sublabel: 'server-wide',
	};

	const pipelines: PipelineDef[] = [];
	for (let i = 0; i < requestRules.length; i++) {
		const rule = requestRules[i];
		const yOffset = ROW_TOP + i * ROW_HEIGHT;
		const pipeline = buildPipelineForRule(rule, yOffset);
		if (pipeline) pipelines.push(pipeline);
	}
	// Shared adapter→queue connection rendered once. Per-pipeline lists carry
	// their own queue→trigger and relay→adapter connections.
	const sharedConnections: ProcessConnectionDef[] = [
		{ from: SHARED_ADAPTER_ID, to: SHARED_QUEUE_ID, dotType: 'packet' },
	];
	return {
		sharedNodes: [sharedAdapter, sharedQueue],
		sharedConnections,
		pipelines,
	};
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
): PipelineDef | null {
	const httpMethod = rule.match.httpMethod ?? 'ANY';
	const endpoint = rule.match.endpoint ?? '*';
	const idPrefix = rule.id;

	const isLoopback = rule.action.targetIp === LOOPBACK_IP;
	const purpose = rule.action.purpose;
	const storeOpPurpose = purpose === 'write' || purpose === 'query' ? purpose : null;

	if (isLoopback && storeOpPurpose) {
		return buildLoopbackPipeline(rule.id, idPrefix, httpMethod, endpoint, storeOpPurpose, yOffset);
	}

	if (purpose === 'response') {
		return buildDirectResponsePipeline(rule.id, idPrefix, httpMethod, endpoint, yOffset);
	}

	if (storeOpPurpose) {
		// External DB — placeholder shape (single segment for now). Future phase
		// will split into two segments around the hibernation point.
		return buildExternalDbPipeline(rule.id, idPrefix, httpMethod, endpoint, storeOpPurpose, rule.action.targetIp, yOffset);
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
): PipelineDef {
	// Layout (left → right): trigger, splitter (Extract Fields),
	// constructor (Build Query, field-port wiry), embedded-db, on-response,
	// send-ok. The inbound adapter is shared across all pipelines (rendered
	// once, vertically centered) — connections reference SHARED_ADAPTER_ID.
	const fields = LOOPBACK_FIELDS[storePurpose];
	const queryTemplate = LOOPBACK_QUERY_TEMPLATES[storePurpose];

	// Layout (left → right): adapter (shared) → queue (shared) → trigger →
	// splitter → constructor → embedded-db → on-response → send-ok. The
	// shared queue sits between the adapter and ALL triggers as a single
	// server-wide compute queue. Each pipeline's `trigger` connects to the
	// shared queue rather than directly to the adapter.
	const trigger: ProcessNodeDef = {
		id: `${prefix}__trigger`, x: X_START + X_SPACING * 2, y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint },
	};
	const splitter: ProcessNodeDef = {
		id: `${prefix}__extract`, x: X_START + X_SPACING * 3, y: yOffset,
		type: 'splitter',
		label: 'Extract Fields',
		sublabel: storePurpose === 'write' ? 'Parse body → fields' : 'Parse query → fields',
		meta: { fields },
	};
	const builder: ProcessNodeDef = {
		id: `${prefix}__build`, x: X_START + X_SPACING * 4, y: yOffset,
		type: 'constructor',
		label: 'Build Query',
		meta: { fields, query: queryTemplate },
	};
	const embeddedDb: ProcessNodeDef = {
		id: `${prefix}__embedded-db`, x: X_START + X_SPACING * 5, y: yOffset,
		type: 'embedded-db',
		label: storePurpose === 'write' ? 'Write' : 'Read',
		sublabel: '127.0.0.1',
	};
	const onResponse: ProcessNodeDef = {
		id: `${prefix}__on-response`, x: X_START + X_SPACING * 6, y: yOffset,
		type: 'event', label: 'On Response',
		sublabel: storePurpose === 'write' ? 'write_ack' : 'query_response',
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: X_START + X_SPACING * 7, y: yOffset,
		type: 'ok', label: 'Send 200 OK',
		sublabel: '→ original sender',
	};
	const relay: ProcessNodeDef = {
		id: `${prefix}__relay`, x: X_START + X_SPACING * 2, y: yOffset + RELAY_DY,
		type: 'relay', label: '',
	};

	const nodes: ProcessNodeDef[] = [
		trigger, splitter, builder, embeddedDb, onResponse, sendOk, relay,
	];

	// Connection list. Indices are referenced by `segment.connectionIndices`
	// to drive live-dot animation. Field connections (splitter → constructor)
	// are parallel: one per field. The dot follows only the first one for
	// Phase 1; the rest are visual decoration showing the multi-field shape.
	// Phase 4 (segment-model split + recombination) will animate them properly.
	const connections: ProcessConnectionDef[] = [];

	connections.push({ from: SHARED_QUEUE_ID, to: trigger.id,  dotType: 'packet' }); // 0: queue → trigger
	connections.push({ from: trigger.id,      to: splitter.id, dotType: 'packet' }); // 1: trigger → splitter

	// One parallel "fields" connection per field.
	const firstFieldConnIdx = connections.length;                                      // 2
	for (let i = 0; i < fields.length; i++) {
		connections.push({
			from: splitter.id, to: builder.id,
			dotType: 'fields',
			fromPort: `right-${i}`,
			toPort: `left-${i}`,
		});
	}

	const buildToDbIdx = connections.length;
	connections.push({ from: builder.id,    to: embeddedDb.id, dotType: 'query' });
	const dbToOnRespIdx = connections.length;
	connections.push({ from: embeddedDb.id, to: onResponse.id, dotType: 'response', dashed: true });
	const onRespToOkIdx = connections.length;
	connections.push({ from: onResponse.id, to: sendOk.id,     dotType: 'response' });
	const okToRelayIdx = connections.length;
	connections.push({ from: sendOk.id,     to: relay.id,      dotType: 'response' });
	const relayToAdapterIdx = connections.length;
	connections.push({ from: relay.id, to: SHARED_ADAPTER_ID,  dotType: 'response', toPort: 'bottom' });

	// Spine = the connection sequence the live dot traverses. Skip parallel
	// field connections except the first one.
	const segmentConnections = [
		0,                  // shared-queue → trigger
		1,                  // trigger → splitter
		firstFieldConnIdx,  // splitter → constructor (one of the field lanes)
		buildToDbIdx,
		dbToOnRespIdx,
		onRespToOkIdx,
		okToRelayIdx,
		relayToAdapterIdx,
	];

	// Fan-out: while the spine dot is on the splitter→constructor lane,
	// also render sister dots on the other field lanes. The dots recombine
	// once progress passes through the constructor.
	const sisterConnectionIndices: number[] = [];
	for (let i = 1; i < fields.length; i++) {
		sisterConnectionIndices.push(firstFieldConnIdx + i);
	}
	const fanOuts: FanOutDef[] = sisterConnectionIndices.length > 0
		? [{
			spineConnectionPosition: 2, // index of firstFieldConnIdx in segmentConnections
			sisterConnectionIndices,
		}]
		: [];

	const segments: SegmentDef[] = [
		{
			index: 0,
			connectionIndices: segmentConnections,
			fanOuts,
			totalCost:
				COMPUTE_COSTS.parseRequest +
				COMPUTE_COSTS.embeddedStoreOp +
				COMPUTE_COSTS.buildResponse,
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
		id: `${prefix}__trigger`, x: X_START + X_SPACING, y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint },
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: X_START + X_SPACING * 2, y: yOffset,
		type: 'ok', label: 'Send 200 OK', sublabel: '→ original sender',
	};
	const relay: ProcessNodeDef = {
		id: `${prefix}__relay`, x: X_START + X_SPACING, y: yOffset + RELAY_DY,
		type: 'relay', label: '',
	};

	const nodes = [trigger, sendOk, relay];
	const connections: ProcessConnectionDef[] = [
		{ from: SHARED_ADAPTER_ID, to: trigger.id, dotType: 'packet' },
		{ from: trigger.id,        to: sendOk.id,  dotType: 'response' },
		{ from: sendOk.id,         to: relay.id,   dotType: 'response' },
		{ from: relay.id, to: SHARED_ADAPTER_ID,   dotType: 'response', toPort: 'bottom' },
	];

	const segments: SegmentDef[] = [
		{
			index: 0,
			connectionIndices: [0, 1, 2, 3],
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
		id: `${prefix}__trigger`, x: X_START + X_SPACING, y: yOffset,
		type: 'trigger', label: 'TRIGGER', sublabel: `${httpMethod} ${endpoint}`,
		meta: { method: httpMethod, endpoint },
	};
	const sendQuery: ProcessNodeDef = {
		id: `${prefix}__send-query`, x: X_START + X_SPACING * 2, y: yOffset,
		type: 'send', label: storePurpose === 'write' ? 'Write DB' : 'Query DB', sublabel: dbIp,
	};
	const onResponse: ProcessNodeDef = {
		id: `${prefix}__on-response`, x: X_START + X_SPACING * 3, y: yOffset,
		type: 'event', label: 'On Response',
	};
	const sendOk: ProcessNodeDef = {
		id: `${prefix}__send-ok`, x: X_START + X_SPACING * 4, y: yOffset,
		type: 'ok', label: 'Send 200 OK',
	};
	const relay: ProcessNodeDef = {
		id: `${prefix}__relay`, x: X_START + X_SPACING, y: yOffset + RELAY_DY,
		type: 'relay', label: '',
	};

	const nodes = [trigger, sendQuery, onResponse, sendOk, relay];
	const connections: ProcessConnectionDef[] = [
		{ from: SHARED_ADAPTER_ID, to: trigger.id,    dotType: 'packet' },
		{ from: trigger.id,        to: sendQuery.id,  dotType: 'packet' },
		{ from: sendQuery.id,      to: onResponse.id, dotType: 'query', dashed: true },
		{ from: onResponse.id,     to: sendOk.id,     dotType: 'response' },
		{ from: sendOk.id,         to: relay.id,      dotType: 'response' },
		{ from: relay.id, to: SHARED_ADAPTER_ID,      dotType: 'response', toPort: 'bottom' },
	];

	const segments: SegmentDef[] = [
		{
			index: 0,
			connectionIndices: [0, 1, 2, 3, 4, 5],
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
