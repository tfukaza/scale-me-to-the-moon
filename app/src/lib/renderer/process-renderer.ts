import { Graphics, Text, TextStyle, Container, CanvasTextMetrics } from 'pixi.js';
import type { FederatedPointerEvent, Ticker } from 'pixi.js';
import { interpolatePolyline, polylineLength, type Point } from '../game/polyline';
import { snapToGrid } from '../game/grid';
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

// ─── Live-task dot ───
//
// One LiveDot per in-flight ComputeEngine task. Each frame, the popup pump
// calls `setLiveTasks(states)` and the renderer reconciles its dot pool
// against the incoming state set: existing dots update their progress,
// new tasks get a new dot, completed tasks vanish.
//
// The "wave" / decorative-particle system that this replaces is intentionally
// gone — dot motion now represents real CPU work (`progressInSegment` derives
// from `1 - cyclesRemaining/totalCost` in the ComputeEngine).

interface LiveDot {
	taskId: string;
	color: number;
	radius: number;
	/** Cached polyline for the current segment — concatenated connection paths. */
	polyline: Point[];
	/**
	 * Cache key for looking up fan-out bands belonging to this dot's segment.
	 * Format: `${ruleId}::${segmentIndex}`.
	 */
	polylineKey: string;
	/** 0..1 along the polyline; -1 means parked (waiting/hibernation). */
	progress: number;
	/** True if the dot should sit at the polyline's end (e.g., during 'waiting'). */
	parked: boolean;
}

/**
 * Precomputed fan-out band for a segment. While a dot's progress is in
 * [startProgress, endProgress], the renderer also draws sister dots —
 * one per sister polyline — at the corresponding lane progress.
 */
interface FanOutBand {
	startProgress: number;
	endProgress: number;
	sisterPolylines: Point[][];
}

/**
/** Internal per-pipeline metadata used to map LiveTaskState → polyline. */
interface PipelineMeta {
	ruleId: string;
	/** Indices into the flat `connections` array, in pipeline order. */
	connectionGlobalIndices: number[];
	segments: SegmentDef[];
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
	 * to (`'parse'` for segment 1, `'respond'` for segment 2). Drives the
	 * per-phase blue/green colouring in `computePaths`. Connections not
	 * present here aren't part of any segment bundle and stay grey.
	 */
	private segmentConnectionGlobalIndices: Map<number, 'parse' | 'waiting' | 'respond'> = new Map();

	private pipelines: PipelineDef[];
	/** Flattened across all pipelines for ease of rendering. */
	private nodes: ProcessNodeDef[];
	private connections: ProcessConnectionDef[];
	private connectionPaths: Point[][] = [];
	/** ruleId → metadata (connection-global-indices, segments) for live-task lookup. */
	private pipelineMetas: Map<string, PipelineMeta> = new Map();
	/** Pre-computed concatenated polyline per (ruleId, segmentIndex). */
	private segmentPolylines: Map<string, Point[]> = new Map();
	/** Pre-computed fan-out bands per (ruleId, segmentIndex). */
	private segmentFanOuts: Map<string, FanOutBand[]> = new Map();

	private liveDots: Map<string, LiveDot> = new Map();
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
			});
			// Mark every connection that belongs to a SegmentDef. The
			// walker now drives dot positions per-entity, so the old
			// per-phase tagging (parse / respond / waiting splits along
			// the polyline) is gone — each connection just gets a flat
			// 'parse' tag for any styling that still keys off the phase
			// enum. The visible parse-vs-respond split now comes from
			// the walker's queue→trigger→db (parse-flavored) vs db→ok
			// (respond-flavored) topology.
			for (const seg of p.segments) {
				const phaseAt = (_position: number): 'parse' | 'waiting' | 'respond' => 'parse';
				for (let position = 0; position < seg.connectionIndices.length; position++) {
					const globalIdx = connectionGlobalIndices[seg.connectionIndices[position]];
					this.segmentConnectionGlobalIndices.set(globalIdx, phaseAt(position));
				}
				if (seg.fanOuts) {
					for (const fan of seg.fanOuts) {
						const phase = phaseAt(fan.spineConnectionPosition);
						for (const localIdx of fan.sisterConnectionIndices) {
							this.segmentConnectionGlobalIndices.set(connectionGlobalIndices[localIdx], phase);
						}
					}
				}
			}
		}

		this.parent.addChild(this.worldContainer);
		this.worldContainer.addChild(this.connectionContainer);
		this.worldContainer.addChild(this.dotContainer);
		// Caller can pass a shared Canvas (so adapters in this pipeline live
		// in the same coord system as the GameRenderer's top-level adapters,
		// letting framework Links cross between layers without translation).
		// Standalone use (preview pages) gets a fresh local canvas.
		this.canvas = opts.canvas ?? new Canvas({ worldContainer: this.worldContainer });
		this.buildNodes();
		this.computePaths();
		this.buildSegmentPolylines();
		if (fitTo) this.fitWorld(fitTo);
		this.setupInput();

		this.tickerFn = () => {
			if (this.showLiveDots) this.drawLiveDots();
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
	 * Update the renderer with the current set of live ComputeEngine tasks.
	 * Called every frame from the popup. Reconciles the dot pool against the
	 * incoming taskId set:
	 *   - new task → new dot (with the right polyline for its segment)
	 *   - existing task → update progress / segment / parked-flag
	 *   - missing task → dot is removed (vanishes without flicker)
	 */
	setLiveTasks(states: readonly LiveTaskState[]): void {
		const seen = new Set<string>();
		const now = performance.now();
		// Per-rule live concurrency. Drives the counter shown in landmark
		// node headers ("× 4" = 4 tasks currently in this pipeline).
		const concurrency = new Map<string, number>();

		for (const state of states) {
			seen.add(state.taskId);
			concurrency.set(state.ruleId, (concurrency.get(state.ruleId) ?? 0) + 1);

			// Detect transitions (fires the glow pulse on the relevant landmark).
			const isNewTask = !this.taskRuleIds.has(state.taskId);
			const prev = this.taskPrevProgress.get(state.taskId) ?? 0;
			const cur = Math.max(0, Math.min(1, state.progressInSegment));
			if (isNewTask) {
				this.pulseLandmark(state.ruleId, 'trigger', now);
				this.taskRuleIds.set(state.taskId, state.ruleId);
			}
			// Halfway crossing → "the request hit the DB" — works for both
			// loopback (synchronous, progress sweeps 0→1) and external (segment
			// changes around hibernation).
			if (prev < 0.5 && cur >= 0.5) {
				this.pulseLandmark(state.ruleId, 'embedded-db', now);
			}
			this.taskPrevProgress.set(state.taskId, cur);

			// Existing dot bookkeeping (only matters if dots are visible).
			if (!this.showLiveDots) continue;
			const meta = this.pipelineMetas.get(state.ruleId);
			if (!meta) continue;
			const segment = meta.segments[state.segmentIndex];
			if (!segment) continue;

			const polylineKey = `${state.ruleId}::${state.segmentIndex}`;
			const polyline = this.segmentPolylines.get(polylineKey);
			if (!polyline || polyline.length < 2) continue;

			let dot = this.liveDots.get(state.taskId);
			if (!dot) {
				dot = {
					taskId: state.taskId,
					color: COLORS.dotPacket,
					radius: DOT_RADIUS,
					polyline,
					polylineKey,
					progress: 0,
					parked: false,
				};
				this.liveDots.set(state.taskId, dot);
			} else {
				// Polyline reference may shift if the task crossed a segment boundary
				dot.polyline = polyline;
				dot.polylineKey = polylineKey;
			}

			dot.progress = cur;
			dot.parked = state.phase === 'waiting';
		}

		// Remove dots and dispatch completion pulses for tasks that left.
		for (const [taskId, ruleId] of this.taskRuleIds) {
			if (seen.has(taskId)) continue;
			this.pulseLandmark(ruleId, 'ok', now);
			this.taskRuleIds.delete(taskId);
			this.taskPrevProgress.delete(taskId);
		}
		for (const taskId of this.liveDots.keys()) {
			if (!seen.has(taskId)) this.liveDots.delete(taskId);
		}

		// Cache concurrency by ruleId — the per-frame `updateNodeVisuals`
		// walk reads this to populate each LandmarkNodeVisual's snapshot.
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
		// Connections and dot polylines reference node positions via getPortPos.
		// Recompute both so wires + dots follow the node in real time.
		this.computePaths();
		this.buildSegmentPolylines();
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
	}


	// ─── Connections ───

	private computePaths(): void {
		this.connectionPaths = [];
		const nodeMap = new Map(this.nodes.map(n => [n.id, n]));

		// Trim Link instances if connection count shrank.
		while (this.linkInstances.length > this.connections.length) {
			const inst = this.linkInstances.pop();
			inst?.destroy();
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

	// computeOrthogonalPath is gone — Connection's geometry='orthogonal'
	// (default) handles every routing case via polyline.computeSimplePath.

	// drawConnections / drawDashedPath / drawArrow / computeOrthogonalPath
	// are gone — every pipeline link is now a `Connection` instance owning
	// its own Graphics. See computePaths.

	// ─── Segment polylines ───

	/**
	 * Pre-compute the concatenated path for each (ruleId, segmentIndex) plus
	 * the fan-out bands within each segment. Called after `computePaths`,
	 * including on every drag tick so dots and sister dots follow node
	 * position changes.
	 */
	private buildSegmentPolylines(): void {
		this.segmentPolylines.clear();
		this.segmentFanOuts.clear();
		for (const meta of this.pipelineMetas.values()) {
			for (const segment of meta.segments) {
				const key = `${meta.ruleId}::${segment.index}`;

				// Build the spine polyline + cumulative length at the start of
				// each spine connection. We need both for fan-out math below.
				const points: Point[] = [];
				const spineConnStartLengths: number[] = [];
				const spineConnLengths: number[] = [];
				let cumulative = 0;
				for (const segConnLocalIdx of segment.connectionIndices) {
					const globalIdx = meta.connectionGlobalIndices[segConnLocalIdx];
					if (globalIdx === undefined) {
						spineConnStartLengths.push(cumulative);
						spineConnLengths.push(0);
						continue;
					}
					const path = this.connectionPaths[globalIdx];
					if (!path || path.length < 2) {
						spineConnStartLengths.push(cumulative);
						spineConnLengths.push(0);
						continue;
					}
					spineConnStartLengths.push(cumulative);
					const segLen = polylineLength(path);
					spineConnLengths.push(segLen);
					cumulative += segLen;
					if (points.length === 0) points.push(...path);
					else points.push(...path.slice(1));
				}
				const totalLen = cumulative;
				this.segmentPolylines.set(key, points);

				// Pre-compute fan-out bands. Progress range is the slice of the
				// spine polyline occupied by the spine connection that triggers
				// the fan-out; sister polylines are stored as-is for laneT
				// interpolation at draw time.
				const bands: FanOutBand[] = [];
				if (segment.fanOuts && totalLen > 0) {
					for (const fanOut of segment.fanOuts) {
						const pos = fanOut.spineConnectionPosition;
						const startLen = spineConnStartLengths[pos] ?? 0;
						const laneLen = spineConnLengths[pos] ?? 0;
						if (laneLen <= 0) continue;
						const startProgress = startLen / totalLen;
						const endProgress = (startLen + laneLen) / totalLen;
						const sisterPolylines: Point[][] = [];
						for (const sisterLocalIdx of fanOut.sisterConnectionIndices) {
							const sisterGlobalIdx = meta.connectionGlobalIndices[sisterLocalIdx];
							if (sisterGlobalIdx === undefined) continue;
							const sisterPath = this.connectionPaths[sisterGlobalIdx];
							if (sisterPath && sisterPath.length >= 2) sisterPolylines.push(sisterPath);
						}
						if (sisterPolylines.length > 0) {
							bands.push({ startProgress, endProgress, sisterPolylines });
						}
					}
				}
				this.segmentFanOuts.set(key, bands);
			}
		}
	}

	// ─── Render dots ───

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

	private drawLiveDots(): void {
		this.dotPoolIndex = 0;

		for (const dot of this.liveDots.values()) {
			if (dot.polyline.length < 2) continue;

			// Parked dots (e.g. waiting for an external DB response) sit at the
			// segment's end node — no movement during hibernation.
			const t = dot.parked ? 1 : Math.max(0, Math.min(1, dot.progress));

			// Fan-out: while progress is within a band, the packet
			// "deconstructs" into per-field sub-packets — N small blue
			// dots travelling the parallel lanes. Outside the band the
			// dot is the unified red packet again. So during a band:
			//   - the spine (first lane) gets a small blue dot
			//   - each sister lane gets a small blue dot
			//   - no red dot is drawn
			// Outside a band the red dot rides the spine as usual.
			const bands = this.segmentFanOuts.get(dot.polylineKey);
			const inBand = bands?.find(
				(b) => t >= b.startProgress && t <= b.endProgress,
			) ?? null;

			if (inBand) {
				const span = inBand.endProgress - inBand.startProgress;
				const laneT = span > 0 ? (t - inBand.startProgress) / span : 0;
				// Spine lane sub-packet (first field).
				const spinePoint = interpolatePolyline(dot.polyline, t);
				const sg0 = this.getDotFromPool();
				sg0.clear();
				sg0.circle(spinePoint.x, spinePoint.y, FIELD_DOT_RADIUS);
				sg0.fill({ color: COLORS.dotField, alpha: 0.85 });
				// Sister-lane sub-packets.
				for (const sisterPath of inBand.sisterPolylines) {
					const sisterPoint = interpolatePolyline(sisterPath, laneT);
					const sg = this.getDotFromPool();
					sg.clear();
					sg.circle(sisterPoint.x, sisterPoint.y, FIELD_DOT_RADIUS);
					sg.fill({ color: COLORS.dotField, alpha: 0.85 });
				}
			} else {
				const point = interpolatePolyline(dot.polyline, t);
				const g = this.getDotFromPool();
				g.clear();
				g.circle(point.x, point.y, dot.radius);
				g.fill({ color: dot.color, alpha: 0.9 });
			}
		}

		// Hide unused pooled graphics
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
		this.liveDots.clear();
	}
}
