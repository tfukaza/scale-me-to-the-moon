import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { FederatedPointerEvent, Ticker } from 'pixi.js';
import { interpolatePolyline, polylineLength, type Point } from '../game/polyline';
import { snapToGrid, type PortSide } from '../game/grid';
import { Connection } from './framework/connection';
import { LandmarkNodeVisual, pulseAlphaFor } from './framework/landmark-node';
import { QueueBufferNodeVisual } from './framework/queue-buffer-node';
import { AdapterNode } from './framework/adapter-node';
import type { NodeVisual } from './framework/node-visual';
import { CORNER_RADIUS } from './framework/visual-rules';

/**
 * Strip the optional `-N` suffix from a process-renderer port name and
 * return the matching grid PortSide. E.g. 'right-3' → 'right'.
 */
function portSideFromName(port: string): PortSide {
	if (port.startsWith('left'))  return 'left';
	if (port.startsWith('right')) return 'right';
	if (port === 'top')           return 'top';
	if (port === 'bottom')        return 'bottom';
	return 'right';
}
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

const ADAPTER_RADIUS = 36;
const ADAPTER_RING_RADIUS = 44;
const QUEUE_BUFFER_W = 50;
const QUEUE_BUFFER_H = 38;
// NODE_CORNER_RADIUS is gone — Phase 4.3 unified all node-body radii to
// the framework's CORNER_RADIUS (8). Imported from visual-rules.ts.
const PORT_RADIUS = 5;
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
 * See docs/compute-model.md "Process Segment Execution" for the full model.
 */
export class ProcessRenderer {
	/** Parent provided by the owner — main canvas's server-interior, or the preview's app.stage. */
	private parent: Container;
	private ticker: Ticker;
	/** Top-level container we own; child of `parent`. All process content lives under here. */
	private worldContainer = new Container();
	private nodeContainers = new Map<string, Container>();
	private connectionContainer = new Container();
	private connectionInstances: Connection[] = [];
	private dotContainer = new Container();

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
		opts: { showLiveDots?: boolean } = {},
	) {
		this.parent = parent;
		this.ticker = ticker;
		this.pipelines = graph.pipelines;
		this.showLiveDots = opts.showLiveDots ?? true;

		// Flatten shared nodes + every pipeline's nodes into a single array.
		// Connections may reference shared node ids by string — that's fine
		// because we resolve them against this combined node list. Live-task
		// metadata is per-pipeline; shared nodes participate in no segments.
		this.nodes = [...graph.sharedNodes];
		this.connections = [];
		// Shared connections (e.g. adapter → queue) come first so per-pipeline
		// connection indices stay stable. They're not part of any segment, so
		// live dots ignore them — pure decoration.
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
		}

		this.parent.addChild(this.worldContainer);
		this.worldContainer.addChild(this.connectionContainer);
		this.worldContainer.addChild(this.dotContainer);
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
		// `toGlobal` walks the parent chain to screen coords. We want a
		// position in the GameRenderer's `worldContainer`, which is the parent
		// of every other Pixi container in the game tree. `toLocal` against
		// the game world container would be ideal but we don't have a handle
		// to it — instead, walk up to the topmost Container ourselves.
		let root: Container = c;
		while (root.parent) root = root.parent;
		const screen = c.toGlobal({ x: 0, y: 0 });
		// Convert screen → game world via the topmost container's inverse
		// transform. Pixi's Container.toLocal does exactly that.
		// (`root` is the Pixi stage; the game's worldContainer is its only
		// child, so toLocal against the worldContainer's child works too.)
		// We delegate to the public API: take the screen point and ask the
		// owning game-world container for its local mapping. The renderer's
		// `worldContainer.toLocal` is the inverse of `toGlobal`.
		// Find the worldContainer (the only child of stage that isn't a HUD).
		const stage = root;
		const world = stage.children[0] as Container | undefined;
		if (!world) return null;
		const local = world.toLocal({ x: screen.x, y: screen.y });
		return { x: local.x, y: local.y };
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
			if (visual instanceof LandmarkNodeVisual) {
				const node = this.nodes.find((n) => n.id === nodeId);
				if (!node) continue;
				const until = this.nodePulseUntil.get(nodeId) ?? 0;
				const ruleId = this.ruleIdFromNodeId(nodeId);
				const count = ruleId ? (this.lastConcurrency.get(ruleId) ?? 0) : 0;
				visual.update({
					pulseAlpha: pulseAlphaFor(until - now, ProcessRenderer.PULSE_MS),
					count,
					glowColor: this.landmarkColorFor(node.type),
					bodyW: this.getNodeWidth(node),
					bodyH: this.getNodeHeight(node),
					headerH: 22,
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
		// docs/TODO-rendering-framework.md.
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
		// Phase 5.3: render the shared inbound adapter visibly here, at its
		// process-graph position (inside the pipelines slot). Variant
		// 'boundary' so it gets the queue-fill ring; the IP label comes from
		// the node's `label` field. Sub-renderer-side ring updates happen
		// in setQueueState (which sets queueRatio).
		const visual = new AdapterNode({ variant: 'boundary', ip: node.label });
		container.addChild(visual.container);
		this.nodeVisuals.set(node.id, visual);
	}

	/**
	 * Queue-buffer node — renders between the entry adapter and each trigger.
	 * Visually represents the *server-wide* compute queue, so all queue-buffer
	 * nodes in the popup show the same fill ratio. Driven by `setQueueRatio`.
	 */
	private buildQueueBufferNode(container: Container, node: ProcessNodeDef): void {
		const w = QUEUE_BUFFER_W;
		const h = QUEUE_BUFFER_H;
		const hw = w / 2;
		const hh = h / 2;

		const body = new Graphics();
		body.roundRect(-hw, -hh, w, h, CORNER_RADIUS);
		body.fill(0xffffff);
		body.stroke({ color: COLORS.processBorder, width: 1.5 });
		container.addChild(body);

		// Label above so it stays readable as the fill grows.
		const label = new Text({
			text: 'Queue',
			style: new TextStyle({
				fontFamily: FONT, fontSize: 9, fill: COLORS.textDim, fontWeight: '700',
			}),
		});
		label.anchor.set(0.5, 0.5);
		label.y = -hh - 8;
		container.addChild(label);

		// QueueBufferNodeVisual owns the fill bar + depth label as private
		// children of its own container. Mounted here so it sits in the
		// node's local coord system.
		const visual = new QueueBufferNodeVisual();
		container.addChild(visual.container);
		this.nodeVisuals.set(node.id, visual);
	}

	private buildRelayNode(container: Container, _node: ProcessNodeDef): void {
		const r = 6;
		const circle = new Graphics();
		circle.circle(0, 0, r);
		circle.fill(COLORS.nodeFill);
		circle.stroke({ color: COLORS.processBorder, width: 1.5 });
		container.addChild(circle);

		// Inner dot
		const dot = new Graphics();
		dot.circle(0, 0, 2);
		dot.fill(COLORS.processBorder);
		container.addChild(dot);
	}

	private buildProcessNode(container: Container, node: ProcessNodeDef): void {
		const { bgColor, borderColor, accentColor } = this.getNodeColors(node.type);
		const w = this.getNodeWidth(node);
		const h = this.getNodeHeight(node);
		const hw = w / 2;
		const hh = h / 2;

		// Body
		const body = new Graphics();
		body.roundRect(-hw, -hh, w, h, CORNER_RADIUS);
		body.fill(bgColor);
		body.stroke({ color: borderColor, width: 1.5 });
		container.addChild(body);

		// Header bar — rounded top corners, squared-off bottom (overlay rect
		// covers the bottom half of the rounded portion).
		const headerH = 22;
		const header = new Graphics();
		header.roundRect(-hw, -hh, w, headerH, CORNER_RADIUS);
		header.rect(-hw, -hh + CORNER_RADIUS, w, headerH - CORNER_RADIUS);
		header.fill(node.type === 'trigger' ? borderColor : COLORS.processHeaderBg);
		container.addChild(header);

		// Header icon
		const icon = new Text({
			text: this.getNodeIcon(node.type),
			style: new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary }),
		});
		icon.anchor.set(0, 0.5);
		icon.x = -hw + 8;
		icon.y = -hh + headerH / 2;
		container.addChild(icon);

		// Header label
		const hLabel = new Text({
			text: node.label,
			style: new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700' }),
		});
		hLabel.anchor.set(0, 0.5);
		hLabel.x = -hw + 22;
		hLabel.y = -hh + headerH / 2;
		container.addChild(hLabel);

		// Body content
		const bodyY = -hh + headerH + 8;
		this.buildNodeBody(container, node, -hw + 8, bodyY, w - 16);

		// Ports (small circles on edges)
		this.buildNodePorts(container, node, hw, hh);

		// Landmark nodes (trigger, embedded-db, send-ok) get a glow overlay
		// + a concurrency counter in the header. Other nodes stay plain.
		// LandmarkNodeVisual owns both decorations as children of its
		// own container; we add that container to the node's body container.
		if (this.isLandmarkType(node.type)) {
			const visual = new LandmarkNodeVisual({ headerH, halfW: hw });
			container.addChild(visual.container);
			this.nodeVisuals.set(node.id, visual);
		}
	}

	private isLandmarkType(t: ProcessNodeDef['type']): boolean {
		return t === 'trigger' || t === 'embedded-db' || t === 'ok';
	}

	private landmarkColorFor(t: ProcessNodeDef['type']): number {
		switch (t) {
			case 'trigger': return COLORS.dotPacket;       // request entering
			case 'embedded-db': return COLORS.dotQuery;    // db op
			case 'ok': return COLORS.dotResponse;          // response leaving
			default: return COLORS.textDim;
		}
	}

	private buildNodeBody(container: Container, node: ProcessNodeDef, x: number, y: number, maxW: number): void {
		switch (node.type) {
			case 'trigger': {
				// Method badge
				const badge = new Graphics();
				badge.roundRect(x, y, 32, 14, 3);
				badge.fill(COLORS.triggerAccent);
				container.addChild(badge);
				const badgeText = new Text({
					text: node.meta?.method as string || 'POST',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: 0xffffff, fontWeight: '700' }),
				});
				badgeText.anchor.set(0.5, 0.5);
				badgeText.x = x + 16;
				badgeText.y = y + 7;
				container.addChild(badgeText);

				// Endpoint
				const ep = new Text({
					text: node.meta?.endpoint as string || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				ep.x = x;
				ep.y = y + 18;
				container.addChild(ep);

				break;
			}
			case 'splitter': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				for (let i = 0; i < fields.length; i++) {
					const rowY = y + i * 20;
					// Separator line between rows
					if (i > 0) {
						const sep = new Graphics();
						sep.moveTo(x - 4, rowY - 4);
						sep.lineTo(x + maxW + 4, rowY - 4);
						sep.stroke({ color: COLORS.processBorder, width: 0.5 });
						container.addChild(sep);
					}
					const ft = new Text({
						text: fields[i],
						style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
					});
					ft.x = x;
					ft.y = rowY;
					container.addChild(ft);
				}
				break;
			}
			case 'constructor': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				for (let i = 0; i < fields.length; i++) {
					const rowY = y + i * 20;
					if (i > 0) {
						const sep = new Graphics();
						sep.moveTo(x - 4, rowY - 4);
						sep.lineTo(x + maxW + 4, rowY - 4);
						sep.stroke({ color: COLORS.processBorder, width: 0.5 });
						container.addChild(sep);
					}
					const ft = new Text({
						text: fields[i],
						style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
					});
					ft.x = x + 10; // indent to leave room for left ports
					ft.y = rowY;
					container.addChild(ft);
				}
				// Query label at bottom
				if (node.meta?.query) {
					const qt = new Text({
						text: '→ ' + (node.meta.query as string),
						style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
					});
					qt.x = x;
					qt.y = y + fields.length * 20 + 2;
					container.addChild(qt);
				}
				break;
			}
			case 'send': {
				const st = new Text({
					text: node.sublabel || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				st.x = x;
				st.y = y;
				container.addChild(st);

				if (node.meta?.tier) {
					const tt = new Text({
						text: node.meta.tier as string,
						style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
					});
					tt.x = x;
					tt.y = y + 14;
					container.addChild(tt);
				}
				break;
			}
			case 'event': {
				const et = new Text({
					text: node.sublabel || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textDim }),
				});
				et.x = x;
				et.y = y;
				container.addChild(et);
				break;
			}
			case 'embedded-db': {
				const st = new Text({
					text: node.sublabel || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				st.x = x;
				st.y = y;
				container.addChild(st);
				break;
			}
			case 'ok': {
				// Status badge
				const badge = new Graphics();
				badge.roundRect(x, y, 28, 14, 3);
				badge.fill(COLORS.textPrimary);
				container.addChild(badge);
				const bt = new Text({
					text: '200',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: 0xffffff, fontWeight: '700' }),
				});
				bt.anchor.set(0.5, 0.5);
				bt.x = x + 14;
				bt.y = y + 7;
				container.addChild(bt);

				const detail = new Text({
					text: node.sublabel || '→ original sender',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				detail.x = x;
				detail.y = y + 18;
				container.addChild(detail);
				break;
			}
		}
	}

	private buildNodePorts(container: Container, node: ProcessNodeDef, hw: number, hh: number): void {
		const borderColor = this.getNodeColors(node.type).borderColor;
		const fields = (node.meta?.fields as unknown as string[]) || [];
		const headerH = 22;

		if (node.type === 'splitter' && fields.length > 0) {
			// Left port (single input)
			const leftPort = new Graphics();
			leftPort.circle(-hw, 0, PORT_RADIUS);
			leftPort.fill(COLORS.nodeFill);
			leftPort.stroke({ color: borderColor, width: 1.5 });
			container.addChild(leftPort);

			// Right ports — one per field
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + headerH + 8 + i * 20 + 6; // centered on row
				const port = new Graphics();
				port.circle(hw, portY, PORT_RADIUS);
				port.fill(COLORS.nodeFill);
				port.stroke({ color: borderColor, width: 1.5 });
				container.addChild(port);
			}
			return;
		}

		if (node.type === 'constructor' && fields.length > 0) {
			// Left ports — one per field
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + headerH + 8 + i * 20 + 6;
				const port = new Graphics();
				port.circle(-hw, portY, PORT_RADIUS);
				port.fill(COLORS.nodeFill);
				port.stroke({ color: borderColor, width: 1.5 });
				container.addChild(port);
			}

			// Right port (single output)
			const rightPort = new Graphics();
			rightPort.circle(hw, 0, PORT_RADIUS);
			rightPort.fill(COLORS.nodeFill);
			rightPort.stroke({ color: borderColor, width: 1.5 });
			container.addChild(rightPort);
			return;
		}

		// Default: single left + right ports
		const leftPort = new Graphics();
		leftPort.circle(-hw, 0, PORT_RADIUS);
		leftPort.fill(COLORS.nodeFill);
		leftPort.stroke({ color: borderColor, width: 1.5 });
		container.addChild(leftPort);

		const rightPort = new Graphics();
		rightPort.circle(hw, 0, PORT_RADIUS);
		rightPort.fill(COLORS.nodeFill);
		rightPort.stroke({ color: borderColor, width: 1.5 });
		container.addChild(rightPort);

		if (node.type === 'send') {
			const topPort = new Graphics();
			topPort.circle(0, -hh, PORT_RADIUS);
			topPort.fill(COLORS.nodeFill);
			topPort.stroke({ color: COLORS.processBorder, width: 1.5 });
			container.addChild(topPort);

			const bottomPort = new Graphics();
			bottomPort.circle(0, hh, PORT_RADIUS);
			bottomPort.fill(COLORS.nodeFill);
			bottomPort.stroke({ color: COLORS.processBorder, width: 1.5 });
			container.addChild(bottomPort);
		}
	}

	private getNodeWidth(node: ProcessNodeDef): number {
		switch (node.type) {
			case 'trigger': return 130;
			case 'splitter': return 95;
			case 'constructor': return 115;
			case 'send': return 120;
			case 'event': return 120;
			case 'ok': return 130;
			case 'embedded-db': return 110;
			default: return 120;
		}
	}

	private getNodeHeight(node: ProcessNodeDef): number {
		switch (node.type) {
			case 'splitter': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				return 22 + fields.length * 20 + 8; // header + rows + padding
			}
			case 'constructor': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				return 22 + fields.length * 20 + 18; // extra space for query label
			}
			case 'trigger': return 54;
			case 'send': return 58;
			case 'event': return 50;
			case 'ok': return 60;
			case 'embedded-db': return 50;
			default: return 50;
		}
	}

	private getNodeColors(type: string): { bgColor: number; borderColor: number; accentColor: number } {
		if (type === 'trigger') {
			return { bgColor: COLORS.triggerBg, borderColor: COLORS.triggerBorder, accentColor: COLORS.triggerAccent };
		}
		// All other nodes use monochrome palette (same as main game UI)
		return { bgColor: COLORS.processBg, borderColor: COLORS.processBorder, accentColor: COLORS.textSecondary };
	}

	private getNodeIcon(type: string): string {
		switch (type) {
			case 'trigger': return '⚡';
			case 'splitter': return '◇';
			case 'constructor': return '⬡';
			case 'send': return '↗';
			case 'event': return '↩';
			case 'ok': return '✓';
			case 'embedded-db': return '▤';
			default: return '•';
		}
	}

	// ─── Connections ───

	private computePaths(): void {
		this.connectionPaths = [];
		const nodeMap = new Map(this.nodes.map(n => [n.id, n]));

		// Trim Connection instances if connection count shrank.
		while (this.connectionInstances.length > this.connections.length) {
			const inst = this.connectionInstances.pop();
			inst?.destroy();
		}

		for (let i = 0; i < this.connections.length; i++) {
			const conn = this.connections[i];
			const from = nodeMap.get(conn.from);
			const to = nodeMap.get(conn.to);
			if (!from || !to) {
				this.connectionPaths.push([]);
				const stale = this.connectionInstances[i];
				if (stale) {
					stale.destroy();
					this.connectionInstances[i] = undefined as unknown as Connection;
				}
				continue;
			}

			const fromPort = conn.fromPort || 'right';
			const toPort = conn.toPort || 'left';
			const fp = this.getPortPos(from, fromPort);
			const tp = this.getPortPos(to, toPort);
			const fromEnd = { x: fp.x, y: fp.y, side: portSideFromName(fromPort) };
			const toEnd   = { x: tp.x, y: tp.y, side: portSideFromName(toPort) };

			let instance = this.connectionInstances[i];
			if (instance) {
				instance.update(fromEnd, toEnd);
			} else {
				instance = new Connection({
					from: fromEnd,
					to:   toEnd,
					style: {
						color: conn.dashed ? COLORS.connDash : COLORS.connLine,
						width: 1.5,
						...(conn.dashed ? { dash: { len: 6, gap: 4 } } : {}),
					},
					arrow: { at: 'end', size: 6 },
				});
				this.connectionContainer.addChild(instance.container);
				this.connectionInstances[i] = instance;
			}

			// Mirror the freshly-computed centerline so buildSegmentPolylines and
			// sister-path lookups can chain segments without re-resolving ports.
			this.connectionPaths.push(instance.centerline as Point[]);
		}
	}

	private getPortPos(node: ProcessNodeDef, port: string): Point {
		if (node.type === 'adapter') {
			switch (port) {
				case 'right': return { x: node.x + ADAPTER_RADIUS, y: node.y };
				case 'left': return { x: node.x - ADAPTER_RADIUS, y: node.y };
				case 'top': return { x: node.x, y: node.y - ADAPTER_RADIUS };
				case 'bottom': return { x: node.x, y: node.y + ADAPTER_RADIUS };
			}
		}
		if (node.type === 'relay') {
			const r = 6;
			switch (port) {
				case 'right': return { x: node.x + r, y: node.y };
				case 'left': return { x: node.x - r, y: node.y };
				case 'top': return { x: node.x, y: node.y - r };
				case 'bottom': return { x: node.x, y: node.y + r };
			}
		}
		const w = this.getNodeWidth(node);
		const h = this.getNodeHeight(node);
		const hw = w / 2;
		const hh = h / 2;

		// Indexed ports: "right-0", "right-1", "left-0", "left-1" etc.
		// Used for per-field ports on splitter (right-N) and constructor (left-N)
		const indexedMatch = port.match(/^(right|left)-(\d+)$/);
		if (indexedMatch) {
			const side = indexedMatch[1];
			const idx = parseInt(indexedMatch[2]);
			const headerH = 22;
			const portY = node.y - hh + headerH + 8 + idx * 20 + 6;
			return {
				x: side === 'right' ? node.x + hw : node.x - hw,
				y: portY,
			};
		}

		switch (port) {
			case 'right': return { x: node.x + hw, y: node.y };
			case 'left': return { x: node.x - hw, y: node.y };
			case 'top': return { x: node.x, y: node.y - hh };
			case 'bottom': return { x: node.x, y: node.y + hh };
		}
		return { x: node.x, y: node.y };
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
			const point = interpolatePolyline(dot.polyline, t);
			const g = this.getDotFromPool();
			g.clear();
			g.circle(point.x, point.y, dot.radius);
			g.fill({ color: dot.color, alpha: 0.9 });

			// Fan-out: while progress is within a band, also render sister dots
			// on each parallel lane at the corresponding lane progress. This
			// gives the splitter→constructor visual its multi-field flow:
			// one parent dot fans out into N child dots and recombines.
			const bands = this.segmentFanOuts.get(dot.polylineKey);
			if (!bands || bands.length === 0) continue;
			for (const band of bands) {
				if (t < band.startProgress || t > band.endProgress) continue;
				const span = band.endProgress - band.startProgress;
				const laneT = span > 0 ? (t - band.startProgress) / span : 0;
				for (const sisterPath of band.sisterPolylines) {
					const sisterPoint = interpolatePolyline(sisterPath, laneT);
					const sg = this.getDotFromPool();
					sg.clear();
					sg.circle(sisterPoint.x, sisterPoint.y, FIELD_DOT_RADIUS);
					sg.fill({ color: COLORS.dotField, alpha: 0.85 });
				}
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
