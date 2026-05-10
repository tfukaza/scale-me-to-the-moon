import { Graphics, Text, TextStyle, Container, CanvasTextMetrics } from 'pixi.js';
import type { FederatedPointerEvent, Ticker } from 'pixi.js';
import type { Point } from '../game/polyline';
import { snapToGrid } from '../game/grid';
import { COMPUTE_COSTS } from '../game/compute';
import { PIPELINE_LINK_COST, PIPELINE_LINK_SPEED } from '../game/nodes/server';
import type { ComputeCost } from './visuals/process-body-node';
import { Canvas } from './framework/canvas';
import { Adapter } from './framework/adapter';
import { Link } from './framework/link';
import { LandmarkNodeVisual, pulseAlphaFor } from './visuals/landmark-node';
import { QueueBufferNodeVisual } from './visuals/queue-buffer-node';
import { AdapterNode } from './visuals/adapter-node';
import {
	ProcessBodyNodeVisual, isLandmarkProcessType, landmarkColorFor,
	processNodeWidth, processNodeHeight,
} from './visuals/process-body-node';
import type { NodeVisual } from './visuals/node-visual';
import { CORNER_RADIUS } from './visuals/visual-rules';

import type {
	ProcessNodeDef,
	ProcessConnectionDef,
	PipelineDef,
	ProcessGraph,
	LiveTaskState,
	SegmentDef,
	FanOutDef,
} from './process-renderer-types';

// Re-export so existing call sites can continue importing from this module.
export type {
	ProcessNodeDef,
	ProcessConnectionDef,
	PipelineDef,
	ProcessGraph,
	LiveTaskState,
	SegmentDef,
	FanOutDef,
};

// ─── Layout constants ───

const DOT_RADIUS = 3.5;
const FIELD_DOT_RADIUS = 2;

/**
 * Entry/exit animation duration (ms) for a packet hopping into a
 * pipeline node. `a` in the model:
 *
 *   first `a` ms          : entry anim — dot lerps from incoming
 *                           link's adapter point → grid slot
 *   middle (N − 2a) ms    : dot sits at grid slot
 *   last `a` ms           : exit anim — dot lerps from grid slot →
 *                           outgoing link's adapter point
 *
 * Where N is the node's actual residence time. When N < 2a the
 * windows shrink so they fit (a_eff = N/2; no dwell phase). For
 * unknown remaining (waiting state, no host pool wired) the dot just
 * sits at its slot.
 */
const NODE_ANIM_A_MS = 80;

/** ms a link flash stays bright after the last packet leaves it. */
const LINK_FLASH_DECAY_MS = 220;
/** Stroke width of the link-flash overlay. */
const LINK_FLASH_WIDTH = 3.5;
/** Color of the link-flash overlay. */
const LINK_FLASH_COLOR = 0xff5252;

/**
 * Grid slot offset table — packets sharing a node spread out into a
 * small 3×3-ish grid centered on the node so multiple residents are
 * visually distinguishable. Filled in priority order; if more
 * visitors arrive than slots, extras stack at the last slot.
 */
const NODE_SLOT_SPACING = 9;
const NODE_SLOT_OFFSETS: ReadonlyArray<{ dx: number; dy: number }> = [
	{ dx: 0,                 dy: 0 },
	{ dx: -NODE_SLOT_SPACING, dy: 0 },
	{ dx:  NODE_SLOT_SPACING, dy: 0 },
	{ dx: 0,                 dy: -NODE_SLOT_SPACING },
	{ dx: 0,                 dy:  NODE_SLOT_SPACING },
	{ dx: -NODE_SLOT_SPACING, dy: -NODE_SLOT_SPACING },
	{ dx:  NODE_SLOT_SPACING, dy: -NODE_SLOT_SPACING },
	{ dx: -NODE_SLOT_SPACING, dy:  NODE_SLOT_SPACING },
	{ dx:  NODE_SLOT_SPACING, dy:  NODE_SLOT_SPACING },
];

function slotOffset(index: number): { dx: number; dy: number } {
	return NODE_SLOT_OFFSETS[Math.min(index, NODE_SLOT_OFFSETS.length - 1)];
}

function lerpPoint(a: Point, b: Point, t: number): Point {
	const tt = Math.max(0, Math.min(1, t));
	return { x: a.x + (b.x - a.x) * tt, y: a.y + (b.y - a.y) * tt };
}

/** Walker entity id → visual lookup for one pipeline. */
interface EntityVisual {
	kind: 'node' | 'link' | 'passive';
	/** When kind === 'node', the visual node id. */
	nodeId?: string;
	/**
	 * When kind === 'link', the global indices into `connectionPaths`
	 * that this walker link maps to (multiple for fan-out lanes — e.g.
	 * trigger → embedded-db over per-field lanes).
	 */
	connectionGlobalIndices?: number[];
}

/** Per-frame derived state for a packet sitting on a node. */
interface NodeDotState {
	taskId: string;
	ruleId: string;
	nodeId: string;
	slotIndex: number;
	elapsedMs: number;
	/** null means unknown — dot stays at slot, no exit lerp. */
	predictedRemainingMs: number | null;
	prevConnIdx?: number;
	nextConnIdx?: number;
	/** Distinguishes color (red request, green response, gray waiting). */
	purpose: 'request' | 'response' | 'waiting';
	/**
	 * Walker-pipeline role. Lets the renderer apply special cases:
	 *   - `db` dispatching: dot animates to the bottom port (toward
	 *     the external DB dispatch leg) and parks there.
	 *   - `db` returning: dot enters from the bottom port (response
	 *     just arrived), animates to slot, then exits to right port.
	 *   - `ok` exit: when there's no nextConn (terminal entity), the
	 *     exit lerp targets the node's right port instead of its
	 *     centre, so the dot visibly heads toward the response leg.
	 */
	entityRole: 'trigger' | 'db' | 'ok' | 'other';
	/** Raw walker meta.purpose — `request` / `query_response` / etc. */
	packetPurpose: string;
}

/**
 * Per-node-type vHz cost. Most landmark nodes have a single value
 * mirroring the segment-level breakdown in `process-graph.ts`:
 *   - trigger      → parseRequest        (segment 0 work)
 *   - ok           → buildResponse       (segment 1 server-side work building the 200 OK)
 *
 * The embedded-db node has TWO legs because the server burns cycles
 * on both ends of the DB hop:
 *   - primary (send)    = serializeQuery       — assembling the query packet
 *   - secondary (recv)  = processDbResponse    — handling the DB return
 *
 * Relays, adapters, and queue nodes are passive and report 0.
 */
function cycleCostFor(type: ProcessNodeDef['type']): ComputeCost {
	switch (type) {
		case 'trigger':
			return { primary: COMPUTE_COSTS.parseRequest };
		case 'embedded-db':
			return {
				primary:        COMPUTE_COSTS.serializeQuery,
				primaryLabel:   'send',
				secondary:      COMPUTE_COSTS.processDbResponse,
				secondaryLabel: 'recv',
			};
		case 'ok':
			return { primary: COMPUTE_COSTS.buildResponse };
		default:
			return { primary: 0 };
	}
}

const COLORS = {
	bg: 0xffffff,
	nodeFill: 0xffffff,
	nodeStroke: 0xdce3ea,
	textPrimary: 0x1b2332,
	textSecondary: 0x656d76,
	textDim: 0x8b949e,
	adapterFill: 0xffffff,
	adapterStroke: 0xdce3ea,
	connLine: 0xc0c8d0,
	connDash: 0xa0a8b0,
	/** Segment-1 (parse phase) compute bundle — request decode + query assembly. */
	connSegmentParse: 0x2563eb,
	/** Segment-2 (respond phase) compute bundle — DB return processing + response build. */
	connSegmentRespond: 0x16a34a,

	// trigger node (only node with color accent)
	triggerBg: 0xfff0f2,
	triggerBorder: 0xffc0c8,
	triggerAccent: 0xff1744,

	// all other process nodes — monochrome like main UI
	processBg: 0xffffff,
	processBorder: 0xdce3ea,
	processHeaderBg: 0xf6f8fa,

	// dot colors
	dotPacket: 0xff1744,
	dotField: 0x00c8ff,
	dotQuery: 0xff8800,
	dotResponse: 0x39ff14,
};

const FONT = '"Space Mono", monospace';
const labelStyle = new TextStyle({ fontFamily: FONT, fontSize: 12, fill: COLORS.textPrimary, fontWeight: '700' });
const sublabelStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textDim });
const headerStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700' });
const bodyStyle = new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary });
const chipStyle = new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textSecondary });
const adapterLabelStyle = new TextStyle({ fontFamily: FONT, fontSize: 11, fill: COLORS.textPrimary, fontWeight: '700' });
const adapterSublabelStyle = new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textDim });

/**
 * TextStyle used to render the endpoint text in a trigger node's header.
 * Kept as a module-level constant so `getNodeWidth` can measure the same
 * style without re-allocating per call.
 */
const triggerEndpointStyle = new TextStyle({
	fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700',
});

// ─── Live-task animation ───
//
// Visual model (replaces the polyline dot-traversal model):
//
//   - When a packet sits on a pipeline NODE (trigger / embedded-db /
//     send-ok), a small dot animates entry → grid slot → exit inside the
//     node body. Driven by walker `elapsedMsOnEntity` and
//     `predictedRemainingMs`. Multi-resident nodes lay out across a 3×3
//     grid centered on the node so concurrency is legible.
//
//   - When a packet sits on a pipeline LINK (the IPC wires connecting
//     stages), the renderer flashes the connecting line and DOES NOT
//     draw a traveling dot. Intra-server links are deliberately near-
//     instantaneous in the sim (~5 ms transit at PIPELINE_LINK_COST =
//     0.25 / PIPELINE_LINK_SPEED = 50) — they model IPC, not network.
//     The flash decays over LINK_FLASH_DECAY_MS so the cue stays
//     readable even when the underlying transit is too brief to perceive.

/** Internal per-pipeline metadata. */
interface PipelineMeta {
	ruleId: string;
	/** Indices into the flat `connections` array, in pipeline order. */
	connectionGlobalIndices: number[];
	segments: SegmentDef[];
	/**
	 * walker entity id → visual lookup. Built per pipeline by inspecting
	 * the pipeline's nodes (by type) and connections (by from→to). Used
	 * by `setLiveTasks` to translate the walker snapshot into per-node
	 * dot state and per-link flash state.
	 */
	entityVisuals: Map<string, EntityVisual>;
}

/**
 * Walker pipeline order — fixed by `ServerNode.installPipelineForRule`.
 * Drives `pickAdjacentConnIdx` so a node visitor can look up the
 * connection polyline of the link entity preceding/following it.
 */
const WALKER_ENTITY_ORDER = ['queue', 'link0', 'trigger', 'link1', 'db', 'link2', 'ok'] as const;

/**
 * Build the walker entity id → visual lookup for one pipeline.
 *
 * The walker pipeline (queue → link0 → trigger → link1 → db → link2 →
 * ok) is the same regardless of pipeline shape; the visual graph
 * varies (3 nodes for loopback, 2 for direct response, 4 for external
 * DB). We map by node type and link from/to:
 *
 *   trigger        → ProcessNodeDef of type 'trigger'
 *   db             → 'embedded-db' (loopback) or 'send'/'event'
 *                    (external DB; closest visual peer for the walker
 *                    db entity)
 *   ok             → 'ok'
 *   link0          → connection(s) ending at the trigger node
 *   link1          → connection(s) from trigger to the db-or-ok node
 *   link2          → connection(s) from the db node to the ok node
 *
 * Walker entities without a visual peer (e.g. db on a direct-response
 * pipeline that has no embedded-db node) are not mapped — the
 * renderer silently skips packets sitting on them.
 */
function buildEntityVisuals(
	p: PipelineDef,
	connectionGlobalIndices: number[],
): Map<string, EntityVisual> {
	const m = new Map<string, EntityVisual>();
	const ruleId = p.ruleId;

	const triggerNode = p.nodes.find(n => n.type === 'trigger');
	const dbNode =
		p.nodes.find(n => n.type === 'embedded-db')
		?? p.nodes.find(n => n.type === 'send')
		?? p.nodes.find(n => n.type === 'event');
	const okNode = p.nodes.find(n => n.type === 'ok');

	if (triggerNode) m.set(`${ruleId}::trigger`, { kind: 'node', nodeId: triggerNode.id });
	if (dbNode)      m.set(`${ruleId}::db`,      { kind: 'node', nodeId: dbNode.id });
	if (okNode)      m.set(`${ruleId}::ok`,      { kind: 'node', nodeId: okNode.id });

	const link0Idxs: number[] = [];
	const link1Idxs: number[] = [];
	const link2Idxs: number[] = [];

	for (let i = 0; i < p.connections.length; i++) {
		const c = p.connections[i];
		const gIdx = connectionGlobalIndices[i];
		if (gIdx === undefined) continue;
		if (triggerNode && c.to === triggerNode.id) {
			link0Idxs.push(gIdx);
		} else if (triggerNode && c.from === triggerNode.id && dbNode && c.to === dbNode.id) {
			link1Idxs.push(gIdx);
		} else if (triggerNode && c.from === triggerNode.id && okNode && c.to === okNode.id) {
			// Direct-response pipelines collapse link1+db+link2 into one
			// visual edge. Tag it as link1 so the dot's flash matches.
			link1Idxs.push(gIdx);
		} else if (dbNode && c.from === dbNode.id && okNode && c.to === okNode.id) {
			link2Idxs.push(gIdx);
		}
	}

	if (link0Idxs.length > 0) m.set(`${ruleId}::link0`, { kind: 'link', connectionGlobalIndices: link0Idxs });
	if (link1Idxs.length > 0) m.set(`${ruleId}::link1`, { kind: 'link', connectionGlobalIndices: link1Idxs });
	if (link2Idxs.length > 0) m.set(`${ruleId}::link2`, { kind: 'link', connectionGlobalIndices: link2Idxs });

	m.set(`${ruleId}::queue`, { kind: 'passive' });

	return m;
}

/**
 * Find the connection global index of the walker link entity
 * preceding (or following) `entityId` in the walker pipeline order.
 * Used by `setLiveTasks` to derive entry / exit screen points for a
 * dot animating inside a node body. Returns undefined if the
 * neighbouring entity is not a link or has no visual mapping (e.g.
 * `ok` has no following entity).
 */
function pickAdjacentConnIdx(
	meta: PipelineMeta,
	entityId: string,
	dir: 'prev' | 'next',
): number | undefined {
	const prefix = `${meta.ruleId}::`;
	if (!entityId.startsWith(prefix)) return undefined;
	const suffix = entityId.slice(prefix.length);
	const idx = (WALKER_ENTITY_ORDER as readonly string[]).indexOf(suffix);
	if (idx < 0) return undefined;
	const neighbour = dir === 'prev' ? idx - 1 : idx + 1;
	if (neighbour < 0 || neighbour >= WALKER_ENTITY_ORDER.length) return undefined;
	const sibId = `${meta.ruleId}::${WALKER_ENTITY_ORDER[neighbour]}`;
	const v = meta.entityVisuals.get(sibId);
	if (!v || v.kind !== 'link') return undefined;
	return v.connectionGlobalIndices?.[0];
}

/**
 * ProcessRenderer — PixiJS canvas for visualizing server process pipelines.
 *
 * Animation speed represents actual compute time:
 *   dot traversal time per segment = segmentCost / cpuSpeed (seconds)
 * Between segments (hibernation while waiting for DB), no dots move.
 * Faster CPU = faster dots. This is not cosmetic — it's a 1:1 representation
 * of how long the virtual CPU takes to process each segment.
 * See docs/game/infrastructure.md "Process Segment Execution" for the full model.
 */
export class ProcessRenderer {
	/** Parent provided by the owner — main canvas's server-interior, or the preview's app.stage. */
	private parent: Container;
	private ticker: Ticker;
	/** Top-level container we own; child of `parent`. All process content lives under here. */
	private worldContainer = new Container();
	private nodeContainers = new Map<string, Container>();
	private connectionContainer = new Container();
	/** Framework Links — replace the deleted `Connection` instances. */
	private linkInstances: (Link | undefined)[] = [];
	/**
	 * Per-link "cy · ms" debug label, parallel to `linkInstances`.
	 * Positioned at each Link's centerline midpoint and reused across
	 * recomputes. Pipeline links carry a constant cost / speed
	 * (`PIPELINE_LINK_COST` / `PIPELINE_LINK_SPEED`) so the text is
	 * static; only the position needs updating each frame.
	 */
	private linkLabels: (Text | undefined)[] = [];
	private dotContainer = new Container();
	/** Framework canvas: tracks every Adapter under us so worldPos() resolves. */
	private canvas: Canvas;
	/**
	 * Per-node "main adapter" for nodes whose entire visual is itself a
	 * single Adapter (process-graph `adapter` and `relay` types). Body /
	 * queue-buffer nodes expose multiple ports via `port(name)` on the
	 * NodeVisual, so they don't appear here.
	 */
	private adapterForNode: Map<string, Adapter> = new Map();
	/**
	 * Global connection index → the compute phase the connection belongs
	 * to (`'parse'` for segment 0, `'respond'` for segment 1). Drives the
	 * per-phase blue/green colouring in `computePaths`. Connections not
	 * present here aren't part of any segment bundle and stay grey.
	 */
	private segmentConnectionGlobalIndices: Map<number, 'parse' | 'respond'> = new Map();

	private pipelines: PipelineDef[];
	/** Flattened across all pipelines for ease of rendering. */
	private nodes: ProcessNodeDef[];
	private connections: ProcessConnectionDef[];
	private connectionPaths: Point[][] = [];
	/** ruleId → metadata (connection-global-indices, segments, entity map). */
	private pipelineMetas: Map<string, PipelineMeta> = new Map();

	/**
	 * Per-frame: in-flight packets sitting on pipeline nodes. Rebuilt
	 * each `setLiveTasks` call. Drives the entry/dwell/exit dot anim in
	 * `drawNodeDots`.
	 */
	private nodeDotStates: Map<string, NodeDotState> = new Map();
	/**
	 * Per-link "flash until" timestamps (perf.now ms). Set by
	 * `setLiveTasks` whenever a packet is on the link's walker peer;
	 * `updateLinkFlashes` consumes the timestamps each frame and pushes
	 * a `LinkHighlight` into the framework Link (cleared when expired).
	 */
	private linkFlashUntil: Map<number, number> = new Map();

	private dotPool: Graphics[] = [];
	private dotPoolIndex = 0;

	// ─── Glow + concurrency counter ───
	//
	// On each `setLiveTasks` call we detect transitions and flash an overlay
	// on the three landmark nodes (trigger / embedded-db / send-ok). The
	// counter text on each landmark shows live concurrency for its rule —
	// "× 4" means there are currently 4 tasks in flight for that pipeline.
	/** perf.now() ms when the pulse should end (0 = no pulse). */
	private nodePulseUntil: Map<string, number> = new Map();
	/**
	 * Single registry of NodeVisual subclasses owning per-frame decorations.
	 * Replaces (Phase 4.1) the parallel `nodeGlowOverlay` / `nodeCountText`
	 * / `queueBufferFills` / `queueBufferTexts` maps. Currently holds
	 * LandmarkNodeVisual (trigger / embedded-db / ok) and
	 * QueueBufferNodeVisual entries; other node types (splitter, send,
	 * relay, etc.) have no per-frame state and are not registered.
	 */
	private nodeVisuals: Map<string, NodeVisual> = new Map();
	/** Latest concurrency counts by ruleId — captured by setLiveTasks for
	 *  the per-frame visual walk. */
	private lastConcurrency: Map<string, number> = new Map();
	/** Per-task last-seen progress, used to detect 0.5-threshold crossings. */
	private taskPrevProgress: Map<string, number> = new Map();
	/** Per-task ruleId, cached so we can dispatch end-of-life events on removal. */
	private taskRuleIds: Map<string, string> = new Map();
	/** ms a pulse stays bright before fading out. */
	private static readonly PULSE_MS = 350;

	/** Latest server queue depth (0..1) — set by GameRenderer each frame. */
	private queueRatio = 0;
	/** Latest absolute queue depth (count) for the buffer label. */
	private queueDepth = 0;

	// Drag — mirrors GameRenderer's per-node pointerdown + stage move/up pattern.
	// Pan/zoom is the owning canvas's job now (the main camera or the preview's
	// fixed app.stage); ProcessRenderer no longer manages a camera.
	private dragging: string | null = null;
	private dragOffset = { x: 0, y: 0 };
	private pointerDownPos = { x: 0, y: 0 };
	private static readonly CLICK_THRESHOLD_PX = 4;
	/** Stage-level handlers we install once and remove on destroy. */
	private onMove: ((e: FederatedPointerEvent) => void) | null = null;
	private onUp: ((e: FederatedPointerEvent) => void) | null = null;

	/** Fired when a node is clicked (pointerdown→pointerup with no drag). */
	onNodeClick: ((nodeId: string) => void) | null = null;

	private tickerFn: (() => void) | null = null;

	/** Configuration knobs the caller can flip per mounting context. */
	private showLiveDots: boolean;

	/**
	 * @param parent  Container the renderer attaches its world to.
	 * @param ticker  Pixi Ticker used to drive per-frame draw.
	 * @param graph   Process graph (pipelines + shared nodes).
	 * @param fitTo   When set, scale + translate the world so the bounding box
	 *                of all process nodes fits inside `fitTo` with padding.
	 * @param opts    Per-mount visual options. The main game suppresses dot
	 *                animations (too fast at 30× to read) in favor of glow +
	 *                counter pulses on the three landmark nodes (trigger,
	 *                embedded-db, send-ok). The preview keeps dots on so the
	 *                visual dataflow story still reads at slow demo speed.
	 */
	constructor(
		parent: Container,
		ticker: Ticker,
		graph: ProcessGraph,
		fitTo?: { width: number; height: number },
		opts: { showLiveDots?: boolean; canvas?: Canvas } = {},
	) {
		this.parent = parent;
		this.ticker = ticker;
		this.pipelines = graph.pipelines;
		this.showLiveDots = opts.showLiveDots ?? true;

		// Flatten shared nodes + every pipeline's nodes into a single
		// array. The graph's shared nodes today are just the queue —
		// the network adapter is rendered exclusively as the boundary
		// adapter on the parent container's perimeter (one adapter in
		// the sim, one adapter in the UI).
		this.nodes = [...graph.sharedNodes];
		this.connections = [];
		if (graph.sharedConnections) {
			this.connections.push(...graph.sharedConnections);
		}
		for (const p of graph.pipelines) {
			const startIdx = this.connections.length;
			this.nodes.push(...p.nodes);
			this.connections.push(...p.connections);
			const connectionGlobalIndices = p.connections.map((_, i) => startIdx + i);
			this.pipelineMetas.set(p.ruleId, {
				ruleId: p.ruleId,
				connectionGlobalIndices,
				segments: p.segments,
				entityVisuals: buildEntityVisuals(p, connectionGlobalIndices),
			});
			// Tag every in-segment connection with its segment's role —
			// segment 0 = `parse` (trigger work, blue), segment 1 =
			// `respond` (DB-return processing + send 200 OK, green).
			// Two-segment pipelines (Moonberry Pi: trigger→db then db→ok
			// after hibernation) light up as two distinct compute
			// bundles; single-segment pipelines (sync handleLoopback
			// fallback) all show up as parse-coloured. Connections not
			// in any segment (e.g. queue→trigger) stay grey — they're
			// queue residency, not compute work.
			for (const seg of p.segments) {
				const phase: 'parse' | 'respond' = seg.index === 0 ? 'parse' : 'respond';
				for (const localIdx of seg.connectionIndices) {
					this.segmentConnectionGlobalIndices.set(connectionGlobalIndices[localIdx], phase);
				}
				if (seg.fanOuts) {
					for (const fan of seg.fanOuts) {
						for (const localIdx of fan.sisterConnectionIndices) {
							this.segmentConnectionGlobalIndices.set(connectionGlobalIndices[localIdx], phase);
						}
					}
				}
			}
		}

		this.parent.addChild(this.worldContainer);
		this.worldContainer.addChild(this.connectionContainer);
		// Caller can pass a shared Canvas (so adapters in this pipeline live
		// in the same coord system as the GameRenderer's top-level adapters,
		// letting framework Links cross between layers without translation).
		// Standalone use (preview pages) gets a fresh local canvas.
		this.canvas = opts.canvas ?? new Canvas({ worldContainer: this.worldContainer });
		this.buildNodes();
		// dotContainer added AFTER node containers so dots draw on top of
		// node body fills (the dots animate inside the nodes — they're
		// "parked" on the node body, not floating between them).
		this.worldContainer.addChild(this.dotContainer);
		this.computePaths();
		if (fitTo) this.fitWorld(fitTo);
		this.setupInput();

		this.tickerFn = () => {
			this.updateLinkFlashes();
			if (this.showLiveDots) this.drawNodeDots();
			this.updateNodeVisuals();
		};
		this.ticker.add(this.tickerFn);
	}

	/**
	 * Push the latest server-wide queue state into the renderer. Drives the
	 * adapter's outer ring (radial fill 0..2π based on `ratio`) and each
	 * queue-buffer node's interior fill bar. Called by GameRenderer each frame
	 * with the snapshot from `ServerNode.getMonitoringSnapshot`.
	 */
	setQueueState(ratio: number, absoluteDepth: number): void {
		this.queueRatio = Math.max(0, Math.min(1, ratio));
		this.queueDepth = Math.max(0, absoluteDepth | 0);
	}


	/**
	 * World-coord position of a process node, accounting for the parent
	 * transform chain (server-container → interior → fitted worldContainer).
	 * Returns null if the node isn't in this pipeline canvas. Used by the
	 * GameRenderer to anchor drop bubbles at the actual drop site.
	 */
	getNodeWorldPos(nodeId: string): { x: number; y: number } | null {
		const c = this.nodeContainers.get(nodeId);
		if (!c) return null;
		return this.containerToWorldPos(c, { x: 0, y: 0 });
	}

	/**
	 * World-coord position of a named port on a process node, if its
	 * NodeVisual exposes that port via `portLocalPos`. Used by Link
	 * anchors so a stub line lands on the visible attachment circle
	 * rather than the node's centre. Returns null if the node has no
	 * such port (callers should fall back to the centre).
	 *
	 * Returned object also carries the port's `side` so orthogonal
	 * routing can orient the line correctly.
	 */
	getNodePortWorldPos(
		nodeId: string, portName: string,
	): { x: number; y: number; side: 'left' | 'right' | 'top' | 'bottom' } | null {
		const c = this.nodeContainers.get(nodeId);
		const visual = this.nodeVisuals.get(nodeId);
		if (!c || !visual) return null;
		const local = visual.portLocalPos(portName);
		if (!local) return null;
		const wp = this.containerToWorldPos(c, { x: local.x, y: local.y });
		if (!wp) return null;
		return { x: wp.x, y: wp.y, side: local.side };
	}

	/**
	 * Resolve a (node-id, port-name) pair to the framework `Adapter` the
	 * port is implemented as. The GameRenderer uses this to wire its
	 * overlay Links (boundary stub, response leg, db-op leg) directly
	 * to in-pipeline ports without going through anchor resolvers.
	 */
	getPortAdapter(nodeId: string, portName: string): Adapter | null {
		const visual = this.nodeVisuals.get(nodeId);
		if (visual instanceof ProcessBodyNodeVisual) return visual.port(portName);
		if (visual instanceof QueueBufferNodeVisual) return visual.port(portName);
		return this.adapterForNode.get(nodeId) ?? null;
	}

	/**
	 * Convert a point in `c`'s local space to the GameRenderer's world
	 * container coords. Walks the parent chain via `toGlobal` then maps
	 * back through the world container's inverse transform.
	 */
	private containerToWorldPos(c: Container, local: { x: number; y: number }): { x: number; y: number } | null {
		let root: Container = c;
		while (root.parent) root = root.parent;
		const screen = c.toGlobal(local);
		const stage = root;
		const world = stage.children[0] as Container | undefined;
		if (!world) return null;
		const w = world.toLocal({ x: screen.x, y: screen.y });
		return { x: w.x, y: w.y };
	}

	/**
	 * Per-frame: walk the NodeVisual registry, build a per-type snapshot
	 * for each, and let the visual update its decorations. Replaces the
	 * old `drawGlowAndCounters` + `drawQueueIndicators` methods (Phase
	 * 4.1) — the per-Map redraw passes are gone; each NodeVisual owns
	 * its decorations as children and its own redraw logic.
	 */
	private updateNodeVisuals(): void {
		const now = performance.now();
		for (const [nodeId, visual] of this.nodeVisuals) {
			if (visual instanceof ProcessBodyNodeVisual) {
				if (!visual.isLandmark) continue;
				const until = this.nodePulseUntil.get(nodeId) ?? 0;
				const ruleId = this.ruleIdFromNodeId(nodeId);
				const count = ruleId ? (this.lastConcurrency.get(ruleId) ?? 0) : 0;
				visual.update({
					pulseAlpha: pulseAlphaFor(until - now, ProcessRenderer.PULSE_MS),
					count,
					glowColor: landmarkColorFor(visual.node.type),
				});
			} else if (visual instanceof QueueBufferNodeVisual) {
				visual.update({ ratio: this.queueRatio, depth: this.queueDepth });
			} else if (visual instanceof AdapterNode) {
				// Inner shared adapter mirrors the server's compute-queue load
				// — same ratio that drives the QueueBufferNodeVisual fill bar.
				visual.update({ queueRatio: this.queueRatio });
			}
		}
	}

	/**
	 * Update the renderer with the current set of in-flight pipeline-walker
	 * visitors. Called every frame from the GameRenderer's snapshot pump.
	 * Translates the walker snapshot into:
	 *
	 *   - per-node dot states (entry/dwell/exit anim, drawn in
	 *     `drawNodeDots`)
	 *   - per-link flash-until timestamps (drawn/decayed in
	 *     `updateLinkFlashes`)
	 *
	 * Also drives the legacy landmark glow pulse and the per-rule
	 * concurrency counter that feeds LandmarkNodeVisual headers.
	 */
	setLiveTasks(states: readonly LiveTaskState[]): void {
		const seen = new Set<string>();
		const now = performance.now();
		const concurrency = new Map<string, number>();
		const newNodeStates = new Map<string, NodeDotState>();
		// Per-node residence count this frame, used to assign distinct
		// grid slots to multi-resident packets.
		const nodeResidentCount = new Map<string, number>();

		for (const state of states) {
			seen.add(state.taskId);
			concurrency.set(state.ruleId, (concurrency.get(state.ruleId) ?? 0) + 1);

			const isNewTask = !this.taskRuleIds.has(state.taskId);
			const prev = this.taskPrevProgress.get(state.taskId) ?? 0;
			const cur = Math.max(0, Math.min(1, state.progressInSegment));
			if (isNewTask) {
				this.pulseLandmark(state.ruleId, 'trigger', now);
				this.taskRuleIds.set(state.taskId, state.ruleId);
			}
			if (prev < 0.5 && cur >= 0.5) {
				this.pulseLandmark(state.ruleId, 'embedded-db', now);
			}
			this.taskPrevProgress.set(state.taskId, cur);

			if (!this.showLiveDots) continue;
			const meta = this.pipelineMetas.get(state.ruleId);
			if (!meta) continue;

			const visual = meta.entityVisuals.get(state.entityId);
			if (!visual) continue;

			if (visual.kind === 'link') {
				// Bump the flash deadline for every connection this walker
				// link maps to (handles fan-out lanes — multiple visual
				// connections share the same walker entity).
				const until = now + LINK_FLASH_DECAY_MS;
				for (const idx of visual.connectionGlobalIndices ?? []) {
					const cur = this.linkFlashUntil.get(idx) ?? 0;
					if (until > cur) this.linkFlashUntil.set(idx, until);
				}
				continue;
			}

			if (visual.kind === 'passive') continue;

			// Node residence: build a NodeDotState for this packet.
			const nodeId = visual.nodeId;
			if (!nodeId) continue;
			const slotIndex = nodeResidentCount.get(nodeId) ?? 0;
			nodeResidentCount.set(nodeId, slotIndex + 1);

			// Adjacent walker entities (preceding link, succeeding link) so
			// we can derive entry/exit screen points from those connection
			// polylines.
			const prevConnIdx = pickAdjacentConnIdx(meta, state.entityId, 'prev');
			const nextConnIdx = pickAdjacentConnIdx(meta, state.entityId, 'next');

			const purpose: 'request' | 'response' | 'waiting' =
				state.phase === 'waiting' ? 'waiting'
				: state.phase === 'respond' ? 'response'
				: 'request';

			const entityRole: NodeDotState['entityRole'] =
				state.entityId.endsWith('::trigger') ? 'trigger'
				: state.entityId.endsWith('::db')      ? 'db'
				: state.entityId.endsWith('::ok')      ? 'ok'
				: 'other';

			newNodeStates.set(state.taskId, {
				taskId: state.taskId,
				ruleId: state.ruleId,
				nodeId,
				slotIndex,
				elapsedMs: state.elapsedMsOnEntity,
				predictedRemainingMs: state.predictedRemainingMs,
				prevConnIdx,
				nextConnIdx,
				purpose,
				entityRole,
				packetPurpose: state.packetPurpose,
			});
		}

		for (const [taskId, ruleId] of this.taskRuleIds) {
			if (seen.has(taskId)) continue;
			this.pulseLandmark(ruleId, 'ok', now);
			this.taskRuleIds.delete(taskId);
			this.taskPrevProgress.delete(taskId);
		}

		this.nodeDotStates = newNodeStates;
		this.lastConcurrency = concurrency;
	}

	private pulseLandmark(ruleId: string, type: 'trigger' | 'embedded-db' | 'ok', now: number): void {
		const nodeId = `${ruleId}__${type}`;
		const cur = this.nodePulseUntil.get(nodeId) ?? 0;
		const until = now + ProcessRenderer.PULSE_MS;
		if (until > cur) this.nodePulseUntil.set(nodeId, until);
	}

	/** "rule-foo__trigger" → "rule-foo". Returns null if the suffix is unknown. */
	private ruleIdFromNodeId(nodeId: string): string | null {
		const i = nodeId.lastIndexOf('__');
		if (i < 0) return null;
		return nodeId.slice(0, i);
	}

	// drawGlowAndCounters is gone — LandmarkNodeVisual.update() owns the
	// glow + count rendering, driven by updateNodeVisuals() each frame.

	/**
	 * Fit all nodes inside `bounds` (width × height in parent-local pixels) by
	 * scaling and translating the worldContainer. Called once at construction
	 * when `fitTo` is provided.
	 */
	private fitWorld(bounds: { width: number; height: number }): void {
		if (this.nodes.length === 0) return;
		const padding = 24;
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (const n of this.nodes) {
			minX = Math.min(minX, n.x - 80);
			maxX = Math.max(maxX, n.x + 80);
			minY = Math.min(minY, n.y - 60);
			maxY = Math.max(maxY, n.y + 60);
		}
		const worldW = (maxX - minX) || 1;
		const worldH = (maxY - minY) || 1;
		const scale = Math.min(
			(bounds.width - padding * 2) / worldW,
			(bounds.height - padding * 2) / worldH,
		);
		// Phase 3: clamp at 1.0 max — fitWorld is now a "scale DOWN to fit"
		// fallback only, never an upscaler. When a scenario's pipeline area
		// is sized to hold its content at 1:1, this is a no-op.
		const finalScale = Math.max(0.1, Math.min(1, scale));
		this.worldContainer.scale.set(finalScale);
		// Center the content within `bounds` (parent-local origin = top-left
		// for container interiors, so we offset by padding instead of centering
		// at sw/2).
		const scaledW = worldW * finalScale;
		const scaledH = worldH * finalScale;
		this.worldContainer.x = (bounds.width - scaledW) / 2 - minX * finalScale;
		this.worldContainer.y = (bounds.height - scaledH) / 2 - minY * finalScale;
	}

	// ─── Input ───
	//
	// Pan/zoom is the owning canvas's job (main GameRenderer's camera, or the
	// preview's static stage). We only handle node drag.

	private setupInput(): void {
		this.worldContainer.eventMode = 'static';

		// Stage-level pointermove/up so drag continues outside the node bounds.
		// We attach to worldContainer rather than `app.stage` because we don't
		// have access to an Application anymore — but worldContainer's events
		// still bubble from anywhere it's a parent of (children + their children
		// dispatch through it). The owning canvas's stage forwards events to
		// our parent → us, so this is sufficient.
		const move = (e: FederatedPointerEvent) => {
			if (this.dragging) this.updateDrag(e);
		};
		const up = (e: FederatedPointerEvent) => {
			if (this.dragging) this.endDrag(e);
		};
		// Bind to a stage-equivalent: walk up to the root container.
		let root: Container = this.worldContainer;
		while (root.parent) root = root.parent;
		root.eventMode = 'static';
		root.on('pointermove', move);
		root.on('pointerup', up);
		root.on('pointerupoutside', up);
		this.onMove = move;
		this.onUp = up;
	}

	private updateDrag(e: FederatedPointerEvent): void {
		const node = this.nodes.find((n) => n.id === this.dragging);
		if (!node) return;
		const pos = e.getLocalPosition(this.worldContainer);
		// Match the top-level GameRenderer drag behavior — every node
		// position lands on the 20-px grid. See visual consistency rules in
		// docs/game/rendering-framework.md.
		node.x = snapToGrid(pos.x + this.dragOffset.x);
		node.y = snapToGrid(pos.y + this.dragOffset.y);
		const cont = this.nodeContainers.get(node.id);
		if (cont) {
			cont.x = node.x;
			cont.y = node.y;
		}
		// Recompute connection polylines so wires + entry/exit anchor
		// points follow the node in real time.
		this.computePaths();
	}

	private endDrag(e: FederatedPointerEvent): void {
		const id = this.dragging;
		if (!id) return;

		// If the pointer barely moved between down and up, treat as a click.
		const pos = e.getLocalPosition(this.worldContainer);
		const dx = pos.x - this.pointerDownPos.x;
		const dy = pos.y - this.pointerDownPos.y;
		const moved = Math.sqrt(dx * dx + dy * dy);
		if (moved < ProcessRenderer.CLICK_THRESHOLD_PX) {
			this.onNodeClick?.(id);
		}

		const cont = this.nodeContainers.get(id);
		if (cont) cont.cursor = 'grab';
		this.dragging = null;
	}

	// ─── Build nodes ───

	private buildNodes(): void {
		for (const node of this.nodes) {
			const container = new Container();
			container.x = node.x;
			container.y = node.y;
			container.eventMode = 'static';
			container.cursor = 'grab';

			if (node.type === 'adapter') {
				this.buildAdapterNode(container, node);
			} else if (node.type === 'relay') {
				this.buildRelayNode(container, node);
			} else if (node.type === 'queue-buffer') {
				this.buildQueueBufferNode(container, node);
			} else {
				this.buildProcessNode(container, node);
			}

			// Per-node pointerdown starts a drag-or-click sequence. The stage
			// pointerup handler dispatches to endDrag, which differentiates
			// click (small movement) from drag (large movement).
			// stopPropagation prevents the stage pointerdown (which starts
			// pan) from firing.
			container.on('pointerdown', (e: FederatedPointerEvent) => {
				this.dragging = node.id;
				const pos = e.getLocalPosition(this.worldContainer);
				this.dragOffset.x = node.x - pos.x;
				this.dragOffset.y = node.y - pos.y;
				this.pointerDownPos = { x: pos.x, y: pos.y };
				container.cursor = 'grabbing';
				e.stopPropagation();
			});

			this.worldContainer.addChild(container);
			this.nodeContainers.set(node.id, container);
		}
	}

	private buildAdapterNode(container: Container, node: ProcessNodeDef): void {
		// Render the inbound adapter as a real framework Adapter (subclass
		// AdapterNode). Direction='auto' so links from either side resolve
		// the cardinal that points at the partner.
		const visual = new AdapterNode({ variant: 'boundary', ip: node.label });
		container.addChild(visual.container);
		this.nodeVisuals.set(node.id, visual);
		this.adapterForNode.set(node.id, visual);
		this.canvas.adopt(visual);
	}

	/**
	 * Queue-buffer node — the server-wide compute queue. Single NodeVisual
	 * owning body, label, fill bar, depth counter, AND framework Adapter
	 * children for left / right / bottom snap ports.
	 */
	private buildQueueBufferNode(container: Container, node: ProcessNodeDef): void {
		const visual = new QueueBufferNodeVisual();
		container.addChild(visual.container);
		this.nodeVisuals.set(node.id, visual);
		this.canvas.adopt(visual);
	}

	private buildRelayNode(container: Container, node: ProcessNodeDef): void {
		const r = 6;
		// Visual circle.
		const circle = new Graphics();
		circle.circle(0, 0, r);
		circle.fill(COLORS.nodeFill);
		circle.stroke({ color: COLORS.processBorder, width: 1.5 });
		container.addChild(circle);
		const dot = new Graphics();
		dot.circle(0, 0, 2);
		dot.fill(COLORS.processBorder);
		container.addChild(dot);

		// Framework Adapter for the relay — spec §2.3: relays carry the
		// adapter contract (links attach to them) but are tagged isRelay
		// so any logic-layer enumeration ignores them, and direction
		// defaults to 'auto' so the relay routes each link toward its
		// partner regardless of which way the relay sits.
		const adapter = new Adapter({ isRelay: true, hitRadius: r });
		container.addChild(adapter.container);
		this.adapterForNode.set(node.id, adapter);
		this.canvas.adopt(adapter);
	}

	/**
	 * Generic process-graph node — trigger, splitter, constructor, send,
	 * event, ok, embedded-db. Delegates the entire visual (body, header,
	 * body content, snap ports, landmark glow) to the framework's
	 * `ProcessBodyNodeVisual`. Connection rendering reads port positions
	 * via `visual.portLocalPos` so lines land on the visible port circles.
	 */
	private buildProcessNode(container: Container, node: ProcessNodeDef): void {
		const visual = new ProcessBodyNodeVisual(node);
		container.addChild(visual.container);
		this.nodeVisuals.set(node.id, visual);
		// Adopting the visual into the canvas walks its NodePort children
		// (registered via the framework `addChild`) so each per-field port
		// becomes a canvas-aware Adapter for `worldPos()` resolution.
		this.canvas.adopt(visual);
		// Seed the per-node cycle cost. Latency text gets filled in once
		// the GameRenderer pipes through the server's current cpuSpeed
		// via `setComputeContext`.
		visual.setComputeContext(cycleCostFor(node.type), this.cpuSpeed);
	}

	/**
	 * Push the server's current `cpuSpeed` (vHz cycles/sec/core) into
	 * the renderer so each compute node's "cy · ms" badge can recompute
	 * its latency. Called by GameRenderer each frame and on slider
	 * changes.
	 */
	setComputeContext(cpuSpeed: number): void {
		this.cpuSpeed = cpuSpeed;
		for (const [id, visual] of this.nodeVisuals) {
			if (visual instanceof ProcessBodyNodeVisual) {
				const node = this.nodes.find((n) => n.id === id);
				if (!node) continue;
				visual.setComputeContext(cycleCostFor(node.type), cpuSpeed);
			}
		}
	}

	private cpuSpeed = 0;


	// ─── Connections ───

	private computePaths(): void {
		this.connectionPaths = [];
		const nodeMap = new Map(this.nodes.map(n => [n.id, n]));

		// Trim Link instances if connection count shrank.
		while (this.linkInstances.length > this.connections.length) {
			const inst = this.linkInstances.pop();
			inst?.destroy();
		}
		while (this.linkLabels.length > this.connections.length) {
			const lbl = this.linkLabels.pop();
			lbl?.destroy();
		}

		for (let i = 0; i < this.connections.length; i++) {
			const conn = this.connections[i];
			const from = nodeMap.get(conn.from);
			const to = nodeMap.get(conn.to);
			if (!from || !to) {
				this.connectionPaths.push([]);
				const stale = this.linkInstances[i];
				if (stale) {
					stale.destroy();
					this.linkInstances[i] = undefined;
				}
				continue;
			}

			const fromPort = conn.fromPort || 'right';
			const toPort = conn.toPort || 'left';
			const adapterA = this.adapterFor(from, fromPort);
			const adapterB = this.adapterFor(to, toPort);
			if (!adapterA || !adapterB) {
				this.connectionPaths.push([]);
				continue;
			}

			let instance = this.linkInstances[i];
			if (!instance) {
				const segPhase = this.segmentConnectionGlobalIndices.get(i);
				const color = conn.dashed
					? COLORS.connDash
					: segPhase === 'parse'   ? COLORS.connSegmentParse
					: segPhase === 'respond' ? COLORS.connSegmentRespond
					: COLORS.connLine;
				instance = new Link({
					adapters: [adapterA, adapterB],
					style: {
						color,
						width: 1.5,
						...(conn.dashed ? { dash: { len: 6, gap: 4 } } : {}),
					},
					arrow: { at: 'end', size: 6 },
				});
				this.connectionContainer.addChild(instance.container);
				this.linkInstances[i] = instance;
			}
			instance.recompute();

			// Per-link "cy · ms" debug label at the centerline midpoint.
			// Pipeline links carry a constant cost / speed (set in
			// `server.ts`), so latency = cost / speed * 1000 ms in
			// game time. Created once and re-positioned on each
			// recompute so it follows endpoint drag.
			let label = this.linkLabels[i];
			if (!label) {
				const ms = (PIPELINE_LINK_COST / PIPELINE_LINK_SPEED) * 1000;
				label = new Text({
					text: `${PIPELINE_LINK_COST}cy · ${ms.toFixed(0)}ms`,
					style: new TextStyle({
						fontFamily: FONT, fontSize: 8, fill: COLORS.textDim,
					}),
				});
				label.anchor.set(0.5, 0.5);
				this.connectionContainer.addChild(label);
				this.linkLabels[i] = label;
			}
			const mid = instance.centerlinePointAt(0.5);
			label.x = mid.x;
			label.y = mid.y - 7;

			// Mirror the freshly-computed centerline so buildSegmentPolylines and
			// sister-path lookups can chain segments without re-resolving ports.
			this.connectionPaths.push(instance.path as Point[]);
		}
	}

	/**
	 * Resolve a (node, port) pair to a framework `Adapter` so a Link can
	 * connect to it. NodeVisual subclasses that own multiple snap ports
	 * (process bodies, queue buffers) expose them via `port(name)`; node
	 * visuals whose entire body is a single Adapter (adapter / relay
	 * types) expose themselves directly via `adapterForNode`.
	 */
	private adapterFor(node: ProcessNodeDef, port: string): Adapter | null {
		const visual = this.nodeVisuals.get(node.id);
		if (visual instanceof ProcessBodyNodeVisual) {
			return visual.port(port);
		}
		if (visual instanceof QueueBufferNodeVisual) {
			return visual.port(port);
		}
		// adapter / relay types have a single Adapter at their center.
		return this.adapterForNode.get(node.id) ?? null;
	}

	/**
	 * Resolve a node's named port to a position in this renderer's
	 * worldContainer space. Used by `drawNodeDots` for role-aware exit
	 * targets (ok → right port toward response leg; db waiting →
	 * bottom port toward dispatch leg).
	 */
	private nodePortPos(nodeId: string, portName: string): Point | null {
		const c = this.nodeContainers.get(nodeId);
		const visual = this.nodeVisuals.get(nodeId);
		if (!c || !visual) return null;
		// Only ProcessBodyNodeVisual exposes named ports we care about
		// here — the trigger / db / ok bodies all derive from it.
		if (!(visual instanceof ProcessBodyNodeVisual)) return null;
		const local = visual.portLocalPos(portName);
		if (!local) return null;
		return { x: c.x + local.x, y: c.y + local.y };
	}

	// computeOrthogonalPath is gone — Connection's geometry='orthogonal'
	// (default) handles every routing case via polyline.computeSimplePath.

	// drawConnections / drawDashedPath / drawArrow / computeOrthogonalPath
	// are gone — every pipeline link is now a `Connection` instance owning
	// its own Graphics. See computePaths.

	// ─── Render dots + flashes ───

	private getDotFromPool(): Graphics {
		if (this.dotPoolIndex < this.dotPool.length) {
			const g = this.dotPool[this.dotPoolIndex++];
			g.visible = true;
			return g;
		}
		const g = new Graphics();
		this.dotContainer.addChild(g);
		this.dotPool.push(g);
		this.dotPoolIndex++;
		return g;
	}

	/**
	 * Per-frame: push the current flash state into each pipeline Link.
	 * A walker visitor on a link entity bumps the flash deadline
	 * (`setLiveTasks` → `linkFlashUntil[connIdx] = now + decay`); this
	 * loop translates the deadline into a `LinkHighlight` whose alpha
	 * decays linearly with remaining time. The Link composes the
	 * highlight on top of its base style — no overlay graphics.
	 */
	private updateLinkFlashes(): void {
		const now = performance.now();
		const expired: number[] = [];
		for (const [connIdx, until] of this.linkFlashUntil) {
			const link = this.linkInstances[connIdx];
			if (!link) {
				expired.push(connIdx);
				continue;
			}
			if (until <= now) {
				link.setHighlight(null);
				expired.push(connIdx);
				continue;
			}
			const remaining = until - now;
			const intensity = Math.max(0, Math.min(1, remaining / LINK_FLASH_DECAY_MS));
			link.setHighlight({
				color: LINK_FLASH_COLOR,
				width: LINK_FLASH_WIDTH,
				alpha: 0.35 + 0.55 * intensity,
			});
		}
		for (const idx of expired) this.linkFlashUntil.delete(idx);
	}

	/**
	 * Animate dots inside pipeline nodes — entry → grid slot → exit.
	 *
	 * For each NodeDotState built in `setLiveTasks`:
	 *   - resolve entry point (incoming connection's terminal vertex
	 *     nearest the node) and exit point (outgoing connection's
	 *     starting vertex)
	 *   - resolve slot center (node's screen pos + per-slot offset)
	 *   - pick anim phase based on elapsedMs / predictedRemainingMs
	 *     vs `a` (NODE_ANIM_A_MS); fall back to slot when remaining
	 *     is unknown (waiting state)
	 *   - draw dot at the lerped position
	 */
	private drawNodeDots(): void {
		this.dotPoolIndex = 0;
		for (const dot of this.nodeDotStates.values()) {
			const nodeContainer = this.nodeContainers.get(dot.nodeId);
			if (!nodeContainer) continue;

			const center: Point = { x: nodeContainer.x, y: nodeContainer.y };
			const entryPath = dot.prevConnIdx !== undefined
				? this.connectionPaths[dot.prevConnIdx]
				: null;
			const exitPath = dot.nextConnIdx !== undefined
				? this.connectionPaths[dot.nextConnIdx]
				: null;

			// Default entry point — terminal vertex of the preceding
			// walker link (e.g. link1 → db arrives at db's left port).
			let entryPoint: Point = entryPath && entryPath.length > 0
				? entryPath[entryPath.length - 1]
				: center;

			// Resolve exit point with role-aware fallback. ok is
			// terminal in the walker pipeline so its standard lerp
			// would target node centre — use the right port instead so
			// the dot visibly heads toward the response leg.
			let exitPoint: Point;
			if (exitPath && exitPath.length > 0) {
				exitPoint = exitPath[0];
			} else if (dot.entityRole === 'ok') {
				exitPoint = this.nodePortPos(dot.nodeId, 'right') ?? center;
			} else {
				exitPoint = center;
			}

			const slot = slotOffset(dot.slotIndex);
			const slotPos: Point = { x: center.x + slot.dx, y: center.y + slot.dy };

			let pos: Point;
			const elapsed = Math.max(0, dot.elapsedMs);
			const remaining = dot.predictedRemainingMs;

			// db has three phases that need distinct animation:
			//
			//   1. dispatching — the visitor has emitted a query packet
			//      to the external DB and is parked at db. In sync /
			//      direct mode it's a CPU "zombie" (cyclesRemaining =
			//      Infinity → predictedRemainingMs is null/Infinity).
			//      In async mode walker.state==='waiting'. Either way:
			//      animate slot → bottom port (where the dispatch leg
			//      drops to the loopback adapter) and park there.
			//
			//   2. returning — the response just arrived. Walker reset
			//      cycles to processDbResponse and replaced the meta
			//      with the response packet (purpose === 'query_response'
			//      or 'write_ack'). Animate bottom port → slot → right
			//      port (toward link2 → ok). Standard entry/dwell/exit
			//      with entryPoint overridden to bottom port.
			//
			//   3. fresh entry — the visitor just arrived from link1.
			//      Standard entry/dwell/exit, no override.
			const dbDispatching =
				dot.entityRole === 'db' &&
				(dot.purpose === 'waiting' ||
					remaining === null ||
					!Number.isFinite(remaining ?? 0));
			const dbReturning =
				dot.entityRole === 'db' &&
				!dbDispatching &&
				(dot.packetPurpose === 'query_response' ||
					dot.packetPurpose === 'write_ack');

			if (dbDispatching) {
				const bottomPort = this.nodePortPos(dot.nodeId, 'bottom') ?? slotPos;
				const a = NODE_ANIM_A_MS;
				if (elapsed < a) {
					pos = lerpPoint(slotPos, bottomPort, elapsed / a);
				} else {
					// Reached the bottom port — packet has logically left
					// the server via the dispatch leg. The on-the-wire
					// transport packet visualises the rest of the trip
					// (server → loopback adapter → SQLite). Skip drawing
					// so the walker dot doesn't linger inside the node
					// while the transport dot crosses the dbop line.
					continue;
				}
			} else {
				if (dbReturning) {
					entryPoint = this.nodePortPos(dot.nodeId, 'bottom') ?? entryPoint;
				}
				if (remaining === null) {
					pos = slotPos;
				} else {
					const totalEstimate = elapsed + remaining;
					const a = totalEstimate <= 0
						? 0
						: Math.max(1, Math.min(NODE_ANIM_A_MS, totalEstimate / 2));
					if (a <= 0) {
						pos = slotPos;
					} else if (elapsed < a) {
						pos = lerpPoint(entryPoint, slotPos, elapsed / a);
					} else if (remaining < a) {
						pos = lerpPoint(slotPos, exitPoint, 1 - remaining / a);
					} else {
						pos = slotPos;
					}
				}
			}

			const color = dot.purpose === 'response' ? COLORS.dotResponse
				: dot.purpose === 'waiting' ? COLORS.dotQuery
				: COLORS.dotPacket;

			const g = this.getDotFromPool();
			g.clear();
			g.circle(pos.x, pos.y, DOT_RADIUS);
			g.fill({ color, alpha: 0.9 });
		}

		for (let i = this.dotPoolIndex; i < this.dotPool.length; i++) {
			this.dotPool[i].visible = false;
		}
	}

	// ─── Cleanup ───

	destroy(): void {
		if (this.tickerFn) {
			this.ticker.remove(this.tickerFn);
			this.tickerFn = null;
		}
		// Detach stage-level handlers we installed.
		let root: Container = this.worldContainer;
		while (root.parent) root = root.parent;
		if (this.onMove) {
			root.off('pointermove', this.onMove);
			this.onMove = null;
		}
		if (this.onUp) {
			root.off('pointerup', this.onUp);
			root.off('pointerupoutside', this.onUp);
			this.onUp = null;
		}
		// Remove our subtree from the parent. Children will be GC'd along with
		// their textures when the owning canvas's Application is destroyed; if
		// the renderer is destroyed independently (e.g. scenario reload), we
		// destroy our own subtree explicitly.
		if (this.worldContainer.parent) {
			this.worldContainer.parent.removeChild(this.worldContainer);
		}
		this.worldContainer.destroy({ children: true });
		this.nodeDotStates.clear();
		this.linkFlashUntil.clear();
	}
}
