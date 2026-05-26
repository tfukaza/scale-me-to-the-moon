import { Application, Graphics, Text, TextStyle, Container, TilingSprite, Rectangle } from 'pixi.js';
import { Simulation } from '../game/simulation-v2';
import { type Packet, type EdgeDef, type NodeType, getPacketColor, DISPLAY_TIME_SCALE } from '../game/types';
import { propagationMsFor } from '../game/link';
import { snapToGrid, computePortPositions, getNodeDims, type PortInfo } from '../game/grid';
import { CONTAINER_HEADER_H, PIPELINE_BOTTOM_RESERVE, pipelineCenterY } from '../game/layout';
import { loadSfx, playSfxThrottled } from '../audio/sfx';
import { deriveProcessGraph } from '../game/process-graph';
import { ProcessRenderer } from './process-renderer';
import type { LiveTaskState } from './process-renderer-types';
import { InternetBoxRenderer } from './internet-box-renderer';
import { UserPopulationRenderer } from './user-population-renderer';
import type { UserPopulationMember } from '../game/users';
import { AdapterNode, ADAPTER_RADIUS, type AdapterSnapshot } from './visuals/adapter-node';
import { PerimeterMount } from './visuals/perimeter-mount';
import { Canvas } from './framework/canvas';
import { Link } from './framework/link';
import { Adapter } from './framework/adapter';
import { SimEdgePortAdapter } from './visuals/sim-edge-port';
import { QueueBarVisual } from './visuals/queue-bar-visual';
import { drawNodeIcon } from './visuals/node-icons';
import { CORNER_RADIUS } from './visuals/visual-rules';
import { getNodeSchema, FALLBACK_SIMPLE_SCHEMA } from './visuals/node-registry';
import { resolveSlots, type ResolvedSlot } from './visuals/slots';
import './visuals/built-in-nodes'; // populates the node registry
import { hasWalker } from '../game/nodes/guards';
import type { AgentSimulation } from '../agent-prototype/AgentSimulation';
import type { AgentBackend } from '../agent-prototype/agent-types';
import type { FederatedPointerEvent } from 'pixi.js';

const NODE_WIDTH = 160;
const NODE_HEIGHT = 120;
const DOT_RADIUS = 3;

/**
 * Map a walker entity id to its 0..1 polyline t along the segment.
 *
 * The pipeline path is `queue → link0 → trigger → link1 → db → link2 →
 * ok` (3 nodes between 3 links — total 6 stops to visit, ignoring the
 * passive queue and ok endpoint). Each link covers 1/3 of the segment
 * polyline, with nodes parked at the boundaries. This matches what the
 * process-graph derivation lays out (3 connections per segment) while
 * giving the walker direct, unambiguous control over which leg the dot
 * is on at any given instant — and therefore over its speed.
 */
function progressFromWalkerEntity(entityId: string, intra: number): number {
	if (entityId.endsWith('::queue')) return 0;
	if (entityId.endsWith('::link0')) return intra / 3;
	if (entityId.endsWith('::trigger')) return 1 / 3;
	if (entityId.endsWith('::link1')) return (1 + intra) / 3;
	if (entityId.endsWith('::db')) return 2 / 3;
	if (entityId.endsWith('::link2')) return (2 + intra) / 3;
	if (entityId.endsWith('::ok')) return 1;
	return 0;
}
const GRID_SPACING = 20;
// QUEUE_BAR_WIDTH / HEIGHT moved into framework/queue-bar-visual.ts
const PORT_RADIUS = 5;
/** Perpendicular offset between the two lines (forward/reverse) of a connection */
const LINE_OFFSET = 5;

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3.0;
const PAN_FRICTION = 0.92;
const PAN_VELOCITY_STOP = 0.5;
const GRID_WORLD_SIZE = 10000;

const COLORS = {
	bg: 0xffffff,
	gridDot: 0xd1d9e0,
	nodeFill: 0xffffff,
	nodeStroke: 0xd1d9e0,
	edgeLine: 0xd1d9e0,
	textPrimary: 0x1b2332,
	textSecondary: 0x656d76,
	textDim: 0x8b949e,
	dot: 0x1b2332,
	queueBg: 0xe8ecf0,
	queueFill: 0x1b2332,
	queueWarn: 0xe16f24,
	queueFull: 0xe5534b,
	port: 0xf6f8fa,
	portStroke: 0xd1d9e0,
	headerBg: 0xf6f8fa,
};

const FONT_HEADING = '"Space Mono", monospace';

const labelStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 14, fill: COLORS.textPrimary });
const statsStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 11, fill: COLORS.textDim });
// queueLabelStyle moved into framework/queue-bar-visual.ts
const edgeLabelStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 10, fill: COLORS.textDim });
const portLabelStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 9, fill: COLORS.textDim });
const bubbleStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 10, fontWeight: '700', fill: 0xffffff });

/**
 * Generic floating-bubble primitive. Used for adapter-drop notifications and
 * fulfilled-request "200" notifications; can be extended for other transient
 * events. Each bubble carries its own anchor + format function so spawn sites
 * stay decoupled from the animation/coalescing code.
 */
interface Bubble {
	container: Container;
	bg: Graphics;
	text: Text;
	/** Coalesce key — drops within COALESCE_MS sharing this key bump count. */
	key: string;
	/** Per-frame anchor lookup. Returns null if the anchor went away. */
	anchor: () => { x: number; y: number } | null;
	/** Render label given the running coalesced count. */
	formatLabel: (count: number) => string;
	bgColor: number;
	count: number;
	/** ms since spawn (real time — bubbles ignore sim pause/timescale). */
	age: number;
}

/** Status → bubble background color. 2xx green, 4xx orange, 5xx red. */
function statusBubbleColor(status: number): number {
	if (status >= 500) return BUBBLE_RED;
	if (status >= 400) return BUBBLE_ORANGE;
	return BUBBLE_GREEN;
}

/** Bubble visual constants — shared across drop / success / future variants. */
const BUBBLE_TTL_MS = 900;          // total lifetime (in sim time)
const BUBBLE_RISE_PX = 18;          // float-up distance over lifetime (world coords)
const BUBBLE_PORT_OFFSET_Y = -14;   // drop bubbles start this far above the port
const BUBBLE_COALESCE_MS = 250;     // bumps within this window merge into one bubble
/** Vivid color palette — picked to read clearly against the white canvas. */
const BUBBLE_RED = 0xef4444;        // drops, 5xx
const BUBBLE_ORANGE = 0xf97316;     // 4xx
const BUBBLE_GREEN = 0x22c55e;      // 2xx

export class GameRenderer {
	private app: Application;
	sim: Simulation;
	private worldContainer: Container = new Container();
	private gridTilingSprite!: TilingSprite;
	private nodeContainers: Map<string, Container> = new Map();
	private nodeStatTexts: Map<string, Text> = new Map();
	private nodeQueueBars: Map<string, QueueBarVisual> = new Map();
	/** Interior Container for "container" nodes — sub-renderers attach here. */
	private nodeInteriors: Map<string, { container: Container; width: number; height: number }> = new Map();
	/**
	 * Per-node slot containers, populated by `buildContainerNode` from the
	 * NodeSchema's `slots`. Each slot is a sub-Container of the interior
	 * positioned + sized to the slot's resolved bounds. Sub-renderers ask
	 * for a specific slot by name (Phase 5.2 — replaces sub-renderers
	 * computing their own bounds inline).
	 *
	 * Outer key: nodeId. Inner key: slot name. Value: { container, bounds
	 * (interior-relative) }.
	 */
	private nodeSlots: Map<string, Map<string, { container: Container; bounds: ResolvedSlot['bounds'] }>> = new Map();
	/**
	 * Per-server boundary adapter Graphics (for 10.0.0.2-style external NICs).
	 * Rendered above the server box body so the wire visually terminates at
	 * the adapter circle straddling the boundary. Driven by the queue state.
	 */
	// adapterVisuals deleted — boundary adapters are gone (Phase 5.3) and the
	// loopback AdapterNode is added directly to the server's container; Pixi
	// destroys it via the parent on scene rebuild.
	/** ProcessRenderer per server with a containerSize. Owns the inline pipeline canvas. */
	private serverProcessRenderers: Map<string, ProcessRenderer> = new Map();
	/**
	 * Per-server map of "trigger key" → ruleId, used by the live-task pump to
	 * translate ComputeEngine task packets into LiveTaskState entries.
	 */
	private serverTriggerLookups: Map<string, Map<string, string>> = new Map();
	/** InternetBoxRenderer for an internet node with a containerSize. */
	private internetBoxRenderer: InternetBoxRenderer | null = null;
	private userPopulationRenderer: UserPopulationRenderer | null = null;
	private edgeContainer: Container = new Container();
	private portGraphics: Container = new Container();
	private portContainers: Map<string, Container> = new Map();
	private edgeLabels: Map<string, Text> = new Map();
	private dotContainer: Container = new Container();
	private portPositions: Map<string, PortInfo> = new Map();
	/** Per-edge framework `Link` for top-level sim graph wires (paired forward/reverse). */
	private edgeLinks: Map<string, Link> = new Map();
	/** Per-edge endpoint Adapters (`${edge.id}-from` / `${edge.id}-to`). */
	private edgePortAdapters: Map<string, SimEdgePortAdapter> = new Map();
	/** Single framework Canvas — adopts every Adapter under this renderer's tree. */
	private canvas: Canvas;
	private lastTime = 0;
	private tickerFn: (() => void) | null = null;

	// smoothedQueueRatios is gone — each QueueBarVisual maintains its own
	// smoothed ratio internally (Phase 4.2).

	/** Set right before ServerNode's generic `drop()` fires when a detailed
	 *  compute-drop event already placed the bubble at the actual site. */
	private skipNextNodeDropFor: string | null = null;

	/**
	 * Per-server boundary adapter — the external NIC visual whose centre
	 * straddles the server container's perimeter. Wraps a draggable
	 * `PerimeterMount<AdapterSnapshot>` (framework primitive) bound to an
	 * AdapterNode visual. The mount's position drives both the proxy-port
	 * resolution (so the Internet→server wire terminates here) and the
	 * stub Connection that bridges it to the inner shared adapter.
	 *
	 * Keyed by `${serverId}|${attachedIp}`; one entry per non-loopback edge.
	 */
	private boundaryAdapters: Map<string, {
		mount: PerimeterMount<AdapterSnapshot>;
		serverId: string;
		ip: string;
	}> = new Map();
	/**
	 * Per-server loopback adapter tracking. The loopback (`127.0.0.1`)
	 * sits inside the container above the embedded DB. We keep a
	 * reference so renderer-level overlay Links can target it (e.g. the
	 * write/read → loopback drop) and so it can be made draggable.
	 *
	 * `localPos` is in the server-container's local coords (origin at
	 * the container centre). The consumer drags by setting `localPos`
	 * and updating the visual's container position.
	 */
	private loopbackAdapters: Map<string, {
		visual: AdapterNode;
		serverId: string;
		ip: string;
		localPos: { x: number; y: number };
	}> = new Map();
	/**
	 * Managed framework Links by id. The renderer creates a Link per
	 * boundary adapter (key: `stub:${serverId}|${ip}`) bridging the
	 * adapter to the server's Queue, and updates each frame. The same
	 * registry can hold any other framework Link the renderer needs.
	 */
	private links: Map<string, Link> = new Map();
	/**
	 * Per-overlay-link flash deadlines (perf.now ms). Mirrors the
	 * pipeline-internal flash mechanism in `ProcessRenderer` for the
	 * three overlay legs the GameRenderer owns:
	 *
	 *   - `stub:<serverId>|<ip>`         boundary adapter → Queue
	 *   - `dbop:<serverId>|<ruleId>`     db bottom port → loopback adapter
	 *   - `response:<serverId>|<ruleId>` send-ok → boundary adapter
	 *
	 * Each frame `updateServerLiveTasks` bumps the deadline based on
	 * the walker snapshot (visitor on `::queue`/`::link0` → stub,
	 * waiting at `::db` → dbop, on `::ok`/`::link2` → response).
	 * `updateOverlayLinkFlashes` reads the deadlines and pushes
	 * highlights into the framework Link.
	 */
	private overlayLinkFlashUntil: Map<string, number> = new Map();

	/** Object pool for dot graphics to avoid creating/destroying them every frame */
	private dotPool: Container[] = [];
	private dotPoolIndex = 0;

	/** Floating notification bubbles (adapter drops, request fulfillments, ...) */
	private bubbleContainer: Container = new Container();
	private bubbles: Bubble[] = [];

	private dragging: string | null = null;
	private dragOffset = { x: 0, y: 0 };
	private pointerDownPos = { x: 0, y: 0 };
	private static readonly DRAG_THRESHOLD = 5;
	/** The PerimeterMount currently being dragged, or null. */
	private draggingMount: PerimeterMount<AdapterSnapshot> | null = null;
	/** Server id whose boundary adapter is being dragged (for parent-world lookup). */
	private draggingMountServerId: string | null = null;
	/** Loopback adapter currently being free-dragged inside its server, or null. */
	private draggingLoopback: {
		visual: AdapterNode;
		serverId: string;
		ip: string;
		localPos: { x: number; y: number };
	} | null = null;

	private selectedNodeId: string | null = null;

	// Camera state
	private cameraX = 0;
	private cameraY = 0;
	private cameraZoom = 1;

	// Pan state
	private isPanning = false;
	private panStartScreen = { x: 0, y: 0 };
	private panStartCamera = { x: 0, y: 0 };
	private panVelocity = { x: 0, y: 0 };
	private lastPanScreen = { x: 0, y: 0 };
	private isInertiaActive = false;

	/** Time control: 0 = paused, 0.25 = normal, 1 = fast, 4 = faster */
	timeScale = 0.25;

	onStats: ((stats: { served: number; active: number; avgLatency: number; timedOut: number; dropped: number; badLatency: number; currentGeneratedRps: number }) => void) | null = null;
	/** Optional per-frame hook for agent simulation (Phase D — agent-driven scenarios). */
	onAgentTick: ((scaledDtMs: number) => void) | null = null;
	onNodeSelect: ((nodeId: string | null) => void) | null = null;
	onNodeDoubleClick: ((nodeId: string) => void) | null = null;

	private lastClickTime: number = 0;
	private lastClickNodeId: string | null = null;
	private static readonly DOUBLE_CLICK_MS = 350;
	onPacketClick: ((packet: Packet | null, screenX: number, screenY: number) => void) | null = null;
	onAdapterClick: ((ip: string, screenX: number, screenY: number) => void) | null = null;

	constructor(app: Application, sim: Simulation) {
		this.app = app;
		this.sim = sim;

		this.app.renderer.background.color = COLORS.bg;

		// worldContainer holds all game objects; camera transforms applied to it
		this.app.stage.addChild(this.worldContainer);
		// Single framework Canvas — every Adapter under us (sim-edge ports,
		// boundary mounts, loopback adapters, in-pipeline NodePorts) gets
		// adopted into this canvas so framework Links resolve worldPos in a
		// single shared coord system.
		this.canvas = new Canvas({ worldContainer: this.worldContainer });

		this.buildGrid();
		this.worldContainer.addChild(this.gridTilingSprite);
		this.worldContainer.addChild(this.edgeContainer);
		this.buildEdgeLabels();
		this.worldContainer.addChild(this.dotContainer);
		this.buildNodes();
		// Mount inline ProcessRenderer for each server with a containerSize.
		// Must run after buildNodes so the interior Containers exist.
		this.mountServerProcessRenderers();
		// Ports render on top of nodes
		this.worldContainer.addChild(this.portGraphics);
		this.buildPorts();
		this.recomputePorts();
		// Notification bubbles float above everything else
		this.worldContainer.addChild(this.bubbleContainer);

		// Subscribe to sim events. Re-bound on scenario reload because
		// +page.svelte builds a new GameRenderer + Simulation each time.
		this.sim.onAdapterDrop = (edgeId, role) => this.spawnDropBubble(edgeId, role);
		// Detailed compute-drop events fire from ServerNode BEFORE the generic
		// onNodeDrop. We claim the drop here (placing the bubble at the actual
		// drop site) and set a "skip-next" guard so the generic handler doesn't
		// double-spawn.
		this.sim.onComputeDropDetail = (info) => {
			this.skipNextNodeDropFor = info.nodeId;
			this.spawnComputeDropBubble(info);
		};
		this.sim.onNodeDrop = (nodeId) => {
			if (this.skipNextNodeDropFor === nodeId) {
				this.skipNextNodeDropFor = null;
				return;
			}
			this.spawnNodeDropBubble(nodeId);
		};
		this.sim.onRequestFulfilled = (nodeId, status) => this.spawnRequestBubble(nodeId, status);
		this.sim.onRequestTimeout = (nodeId) => this.spawnTimeoutBubble(nodeId);

		// Preload notification sounds. Idempotent across renderer rebuilds
		// (scenario switches), and silent if any asset is missing.
		void loadSfx('200_notif', '/sounds/200_notif.mp3');
		void loadSfx('404', '/sounds/404.mp3');
		void loadSfx('error', '/sounds/error.mp3');

		// Initialize camera to frame all nodes
		this.zoomToFit();

		// Set up input: pan, zoom, drag, click
		this.setupInputHandlers();
		this.setupCameraInput();

		this.tickerFn = () => {
			const now = performance.now();
			let rawDt = this.lastTime === 0 ? 16 : now - this.lastTime;
			this.lastTime = now;

			// Browsers throttle requestAnimationFrame when the tab is hidden,
			// then deliver one huge accumulated dt on resume. That dt would
			// advance the sim by seconds in a single frame, saturating
			// every buffer in sight (visible as "ghost drops" right after
			// switching back to the tab). Cap the per-frame raw dt to ~64ms
			// — agents and packets still advance smoothly when visible, and
			// after a long away period we just drop the missing wall-clock
			// time on the floor instead of dumping it into the sim at once.
			if (rawDt > 64) rawDt = 64;

			const dt = rawDt * this.timeScale;
			if (dt > 0) {
				this.sim.update(dt);
				// Drive the agent system on the same scaled clock as the sim,
				// so pause/speed controls + popup-open slowdown all apply.
				this.onAgentTick?.(dt);
			}
			// Bubbles tick on sim time so they speed up / slow down / freeze
			// in lockstep with the simulation (e.g. while paused, a bubble
			// holds at its current pose; at 4× speed it floats away faster).
			this.updateBubbles(dt);
			this.updateInertia();
			this.applyCamera();
			this.updateServerLiveTasks();
			this.render(); // always render so dragging/selection works while paused
		};
		this.app.ticker.add(this.tickerFn);
		this.app.ticker.start();
	}

	// ─── Camera ───

	screenToWorld(sx: number, sy: number): { x: number; y: number } {
		const screenW = this.app.screen.width;
		const screenH = this.app.screen.height;
		return {
			x: (sx - screenW / 2) / this.cameraZoom + this.cameraX,
			y: (sy - screenH / 2) / this.cameraZoom + this.cameraY,
		};
	}

	worldToScreen(wx: number, wy: number): { x: number; y: number } {
		const screenW = this.app.screen.width;
		const screenH = this.app.screen.height;
		return {
			x: (wx - this.cameraX) * this.cameraZoom + screenW / 2,
			y: (wy - this.cameraY) * this.cameraZoom + screenH / 2,
		};
	}

	private applyCamera(): void {
		const screenW = this.app.screen.width;
		const screenH = this.app.screen.height;
		this.worldContainer.scale.set(this.cameraZoom);
		this.worldContainer.x = screenW / 2 - this.cameraX * this.cameraZoom;
		this.worldContainer.y = screenH / 2 - this.cameraY * this.cameraZoom;
	}

	zoomToFit(): void {
		const nodes = this.sim.nodes;
		if (nodes.length === 0) return;

		const padding = 100;

		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (const node of nodes) {
			const dims = getNodeDims(node);
			minX = Math.min(minX, node.x - dims.width / 2);
			maxX = Math.max(maxX, node.x + dims.width / 2);
			minY = Math.min(minY, node.y - dims.height / 2);
			maxY = Math.max(maxY, node.y + dims.height / 2);
		}

		minX -= padding;
		minY -= padding;
		maxX += padding;
		maxY += padding;

		const worldW = maxX - minX;
		const worldH = maxY - minY;
		const screenW = this.app.screen.width;
		const screenH = this.app.screen.height;

		const zoomX = screenW / worldW;
		const zoomY = screenH / worldH;
		this.cameraZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min(zoomX, zoomY)));

		this.cameraX = (minX + maxX) / 2;
		this.cameraY = (minY + maxY) / 2;
	}

	private recomputePorts(): void {
		this.portPositions = computePortPositions(this.sim.nodes, this.sim.edges);
		this.resolveProxyPorts();
		this.resolveBoundaryAdapterPorts();
		this.recomputePaths();
	}

	/**
	 * Terminate every network wire AT its node's ethernet (NIC) adapter.
	 *
	 * A boundary AdapterNode is auto-created for each non-loopback edge
	 * endpoint on a container node (see `buildContainerAdapters`). Wherever
	 * one exists, the wire's terminal must land on that draggable circle
	 * rather than the bare box border — so we override the computed port
	 * position with the adapter's live world position. This runs after
	 * `resolveProxyPorts` so it also covers edges that opted into an
	 * explicit `kind: 'proxy'` port (the boundary adapter is the single
	 * source of truth for where a network wire ends).
	 *
	 * Keyed by `${nodeId}|${ip}` so a node with several NICs routes each
	 * wire to its own adapter. Cheap pointer arithmetic; safe to re-run
	 * every recompute (server drag, adapter drag, scenario load).
	 */
	private resolveBoundaryAdapterPorts(): void {
		for (const edge of this.sim.edges) {
			this.snapEndpointToBoundaryAdapter(edge.id, 'from', edge.from, edge.fromAdapterIp);
			this.snapEndpointToBoundaryAdapter(edge.id, 'to', edge.to, edge.toAdapterIp);
		}
	}

	private snapEndpointToBoundaryAdapter(
		edgeId: string, end: 'from' | 'to', nodeId: string, ip: string,
	): void {
		const entry = this.boundaryAdapters.get(`${nodeId}|${ip}`);
		if (!entry) return;
		const node = this.sim.nodes.find((n) => n.id === nodeId);
		if (!node) return;
		const wp = entry.mount.worldPos({ x: node.x, y: node.y });
		this.portPositions.set(`${edgeId}-${end}`, { x: wp.x, y: wp.y, side: entry.mount.side });
	}

	/**
	 * Phase 5.3: post-process portPositions, replacing entries for edges
	 * whose declared port is `kind: 'proxy'` with the resolved target's
	 * world position. Allows a container to expose a child's port
	 * (e.g., the inner shared adapter) as one of its own top-level ports
	 * — the wire terminates at the resolved target directly, eliminating
	 * the need for a separate boundary-stub Connection.
	 */
	private resolveProxyPorts(): void {
		for (const node of this.sim.nodes) {
			if (!node.ports) continue;
			for (const [portId, spec] of Object.entries(node.ports)) {
				if (spec.kind !== 'proxy') continue;
				const resolved = this.resolveProxy(node.id, spec.through);
				if (!resolved) continue;
				// Update every edge that uses this port.
				for (const edge of this.sim.edges) {
					if (edge.from === node.id && edge.fromPortId === portId) {
						this.portPositions.set(`${edge.id}-from`, resolved);
					}
					if (edge.to === node.id && edge.toPortId === portId) {
						this.portPositions.set(`${edge.id}-to`, resolved);
					}
				}
			}
		}
	}

	/**
	 * Look up a proxy target. Format: `<targetNodeId>.<targetPortId>` —
	 * the target node is searched first in this container's ProcessRenderer
	 * (process-graph nodes), then in the top-level sim graph.
	 *
	 * If the container has a boundary adapter, the wire from outside should
	 * terminate AT that draggable circle on the perimeter — not at the
	 * inner adapter buried inside the pipelines slot. The stub Connection
	 * (a framework Link, see updateLinks) bridges the boundary adapter to the
	 * inner adapter so the visual flow stays continuous.
	 */
	private resolveProxy(containerId: string, through: string): PortInfo | null {
		const dot = through.indexOf('.');
		if (dot < 0) return null;
		const targetNodeId = through.slice(0, dot);

		// Boundary adapter takes precedence: any wire that would otherwise
		// land on the inner shared adapter lands on the draggable boundary
		// circle instead. The PerimeterMount knows its current world
		// position and side; the renderer just translates that into a
		// PortInfo for the wire's terminal.
		const serverNode = this.sim.nodes.find((n) => n.id === containerId);
		if (serverNode) {
			const entry = this.findBoundaryEntry(containerId);
			if (entry) {
				const wp = entry.mount.worldPos({ x: serverNode.x, y: serverNode.y });
				return { x: wp.x, y: wp.y, side: entry.mount.side };
			}
		}

		// Try the container's ProcessRenderer first.
		const pr = this.serverProcessRenderers.get(containerId);
		if (pr) {
			const worldPos = pr.getNodeWorldPos(targetNodeId);
			if (worldPos) {
				// Side defaults to 'left' since proxy targets are typically
				// adapters that the wire enters from outside.
				return { x: worldPos.x, y: worldPos.y, side: 'left' };
			}
		}
		// Fallback: top-level sim node (rare).
		const target = this.sim.nodes.find((n) => n.id === targetNodeId);
		if (target) return { x: target.x, y: target.y, side: 'left' };
		return null;
	}

	private recomputePaths(): void {
		const seen = new Set<string>();
		for (const edge of this.sim.edges) {
			// Loopback edges (e.g. server ↔ embedded SQLite over `127.0.0.1`)
			// are visualised by the in-server "loopback ethernet" Link — a
			// single thin line drawn inside the server container — instead
			// of the paired network style. The Link is created in
			// buildContainerNode and stored under `edgeLinks`; we just
			// recompute it here so it tracks server / partner drag.
			if (edge.linkType === 'loopback') {
				seen.add(edge.id);
				this.edgeLinks.get(edge.id)?.recompute();
				continue;
			}

			const fpInfo = this.portPositions.get(`${edge.id}-from`);
			const tpInfo = this.portPositions.get(`${edge.id}-to`);
			if (!fpInfo || !tpInfo) continue;
			seen.add(edge.id);

			let link = this.edgeLinks.get(edge.id);
			if (!link) {
				const fromAdapter = this.simEdgeAdapter(edge.id, 'from');
				const toAdapter   = this.simEdgeAdapter(edge.id, 'to');
				link = new Link({
					adapters: [fromAdapter, toAdapter],
					style: { color: COLORS.edgeLine, width: 1.5 },
					pair: { offset: LINE_OFFSET },
				});
				this.edgeContainer.addChild(link.container);
				this.edgeLinks.set(edge.id, link);
			}
			link.recompute();
		}
		// Remove stale links (edges that no longer exist).
		for (const [id, link] of this.edgeLinks) {
			if (!seen.has(id)) {
				link.destroy();
				this.edgeLinks.delete(id);
				this.edgePortAdapters.delete(`${id}-from`);
				this.edgePortAdapters.delete(`${id}-to`);
			}
		}
	}

	/**
	 * Get-or-create a `SimEdgePortAdapter` for one end of a sim edge.
	 * The adapter pulls live `PortInfo` from `portPositions` each time
	 * its `worldPos()` runs, so node-drag updates flow into Link.recompute
	 * without the renderer having to push positions per edge.
	 */
	private simEdgeAdapter(edgeId: string, end: 'from' | 'to'): SimEdgePortAdapter {
		const key = `${edgeId}-${end}`;
		const existing = this.edgePortAdapters.get(key);
		if (existing) return existing;
		const adapter = new SimEdgePortAdapter(() => this.portPositions.get(key));
		this.canvas.adopt(adapter);
		this.edgePortAdapters.set(key, adapter);
		return adapter;
	}

	/** Get port position for an edge endpoint, falling back to node center if not computed. */
	private getPort(edgeId: string, end: 'from' | 'to', node: { x: number; y: number }): { x: number; y: number } {
		const info = this.portPositions.get(`${edgeId}-${end}`);
		return info ? { x: info.x, y: info.y } : { x: node.x, y: node.y };
	}

	// ─── Grid ───

	private buildGrid(): void {
		const tileGraphics = new Graphics();
		tileGraphics.circle(GRID_SPACING / 2, GRID_SPACING / 2, 0.5);
		tileGraphics.fill(COLORS.gridDot);

		const tileTexture = this.app.renderer.generateTexture({
			target: tileGraphics,
			frame: new Rectangle(0, 0, GRID_SPACING, GRID_SPACING),
		});

		this.gridTilingSprite = new TilingSprite({
			texture: tileTexture,
			width: GRID_WORLD_SIZE,
			height: GRID_WORLD_SIZE,
		});
		this.gridTilingSprite.x = -GRID_WORLD_SIZE / 2;
		this.gridTilingSprite.y = -GRID_WORLD_SIZE / 2;
	}

	// ─── Input ───

	private setupCameraInput(): void {
		this.app.canvas.addEventListener('wheel', (e: WheelEvent) => {
			e.preventDefault();

			const bounds = this.app.canvas.getBoundingClientRect();
			const sx = e.clientX - bounds.left;
			const sy = e.clientY - bounds.top;

			// World point under cursor before zoom
			const worldBefore = this.screenToWorld(sx, sy);

			// Adjust zoom
			const zoomFactor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
			this.cameraZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.cameraZoom * zoomFactor));

			// World point under cursor after zoom (camera pos unchanged)
			const worldAfter = this.screenToWorld(sx, sy);

			// Adjust camera so worldBefore stays under cursor
			this.cameraX += worldBefore.x - worldAfter.x;
			this.cameraY += worldBefore.y - worldAfter.y;
		}, { passive: false });
	}

	private setupInputHandlers(): void {
		this.app.stage.eventMode = 'static';
		this.worldContainer.eventMode = 'static';

		// Pointermove: handles boundary-adapter drag, loopback adapter drag, node drag, and pan.
		this.app.stage.on('pointermove', (e: FederatedPointerEvent) => {
			if (this.draggingMount && this.draggingMountServerId) {
				const serverNode = this.sim.nodes.find((n) => n.id === this.draggingMountServerId);
				if (!serverNode) return;
				const world = e.getLocalPosition(this.worldContainer);
				this.draggingMount.setLocalFromWorld(world, { x: serverNode.x, y: serverNode.y });
				return;
			}
			if (this.draggingLoopback) {
				const lp = this.draggingLoopback;
				const serverNode = this.sim.nodes.find((n) => n.id === lp.serverId);
				if (!serverNode) return;
				const world = e.getLocalPosition(this.worldContainer);
				lp.localPos.x = world.x - serverNode.x;
				lp.localPos.y = world.y - serverNode.y;
				lp.visual.container.x = lp.localPos.x;
				lp.visual.container.y = lp.localPos.y;
				// The loopback ethernet Link (server-side AdapterNode →
				// SQLite SimEdgePortAdapter) lives in `edgeLinks`, which
				// only recomputes inside `recomputePaths`. Trigger that so
				// the line tracks the adapter while it's being dragged.
				this.recomputePaths();
				return;
			}
			if (this.dragging) {
				const dragNode = this.sim.nodes.find((n) => n.id === this.dragging);
				if (!dragNode) return;
				const pos = e.getLocalPosition(this.worldContainer);
				dragNode.x = snapToGrid(pos.x + this.dragOffset.x);
				dragNode.y = snapToGrid(pos.y + this.dragOffset.y);
				const cont = this.nodeContainers.get(this.dragging);
				if (cont) {
					cont.x = dragNode.x;
					cont.y = dragNode.y;
				}
				this.recomputePorts();
			} else if (this.isPanning) {
				this.updatePan(e);
			}
		});

		// Pointerup: ends drag or pan
		this.app.stage.on('pointerup', (e: FederatedPointerEvent) => {
			if (this.draggingMount) {
				this.draggingMount.endDrag();
				this.draggingMount = null;
				this.draggingMountServerId = null;
				return;
			}
			if (this.draggingLoopback) {
				this.draggingLoopback.visual.container.cursor = 'grab';
				this.draggingLoopback = null;
				return;
			}
			if (this.dragging) {
				const pos = e.getLocalPosition(this.worldContainer);
				const dx = pos.x - this.pointerDownPos.x;
				const dy = pos.y - this.pointerDownPos.y;
				const distance = Math.sqrt(dx * dx + dy * dy);

				if (distance < GameRenderer.DRAG_THRESHOLD / this.cameraZoom) {
					// Click, not drag — check for double click
					const now = performance.now();
					if (this.lastClickNodeId === this.dragging && now - this.lastClickTime < GameRenderer.DOUBLE_CLICK_MS) {
						// Double click → open popup
						this.onNodeDoubleClick?.(this.dragging);
						this.lastClickNodeId = null;
					} else {
						// Single click → select
						this.selectNode(this.dragging);
						this.lastClickNodeId = this.dragging;
						this.lastClickTime = now;
					}
				}

				const cont = this.nodeContainers.get(this.dragging);
				if (cont) cont.cursor = 'grab';
				this.dragging = null;
			} else if (this.isPanning) {
				this.endPan();
			}
		});

		// Pointerdown on background: deselect + start pan
		this.app.stage.on('pointerdown', (e: FederatedPointerEvent) => {
			const target = e.target;
			if (target === this.app.stage || target === this.worldContainer || target === this.gridTilingSprite) {
				this.selectNode(null);
				this.startPan(e);
			}
		});
	}

	private startPan(e: FederatedPointerEvent): void {
		this.isPanning = true;
		this.isInertiaActive = false;
		const bounds = this.app.canvas.getBoundingClientRect();
		const sx = e.clientX - bounds.left;
		const sy = e.clientY - bounds.top;
		this.panStartScreen = { x: sx, y: sy };
		this.lastPanScreen = { x: sx, y: sy };
		this.panStartCamera = { x: this.cameraX, y: this.cameraY };
		this.panVelocity = { x: 0, y: 0 };
	}

	private updatePan(e: FederatedPointerEvent): void {
		if (!this.isPanning) return;
		const bounds = this.app.canvas.getBoundingClientRect();
		const sx = e.clientX - bounds.left;
		const sy = e.clientY - bounds.top;

		const dxScreen = sx - this.panStartScreen.x;
		const dyScreen = sy - this.panStartScreen.y;

		this.cameraX = this.panStartCamera.x - dxScreen / this.cameraZoom;
		this.cameraY = this.panStartCamera.y - dyScreen / this.cameraZoom;

		// Track velocity for inertia
		this.panVelocity.x = (sx - this.lastPanScreen.x) / this.cameraZoom;
		this.panVelocity.y = (sy - this.lastPanScreen.y) / this.cameraZoom;
		this.lastPanScreen = { x: sx, y: sy };
	}

	private endPan(): void {
		if (!this.isPanning) return;
		this.isPanning = false;

		const speed = Math.sqrt(this.panVelocity.x ** 2 + this.panVelocity.y ** 2);
		if (speed > PAN_VELOCITY_STOP) {
			this.isInertiaActive = true;
		}
	}

	private updateInertia(): void {
		if (!this.isInertiaActive) return;

		this.cameraX -= this.panVelocity.x;
		this.cameraY -= this.panVelocity.y;
		this.panVelocity.x *= PAN_FRICTION;
		this.panVelocity.y *= PAN_FRICTION;

		const speed = Math.sqrt(this.panVelocity.x ** 2 + this.panVelocity.y ** 2);
		if (speed < PAN_VELOCITY_STOP) {
			this.isInertiaActive = false;
		}
	}

	// ─── Build ───

	private buildEdgeLabels(): void {
		for (const edge of this.sim.edges) {
			const label = new Text({ text: '', style: edgeLabelStyle });
			label.anchor.set(0.5, 0);
			this.worldContainer.addChild(label);
			this.edgeLabels.set(edge.id, label);
		}
	}

	private buildNodes(): void {
		for (const node of this.sim.nodes) {
			const container = new Container();
			container.x = node.x;
			container.y = node.y;
			container.eventMode = 'static';
			container.cursor = 'grab';

			// Dispatch via the framework registry (Phase 5.1). If a NodeType has
			// no entry, fall back to a 160×120 simple node — same visual as
			// before. The container vs simple distinction now comes from the
			// schema's `layout` field, not from `node.containerSize` directly,
			// though scenarios can still override the size via containerSize.
			const schema = getNodeSchema(node.type) ?? FALLBACK_SIMPLE_SCHEMA;
			if (schema.layout === 'container') {
				this.buildContainerNode(container, node);
			} else {
				this.buildSimpleNode(container, node);
			}

			// Per-node pointerdown: start drag.
			// Container nodes only initiate drag from their header bar so the
			// interior remains free for sub-renderer interactions.
			container.on('pointerdown', (e) => {
				if (node.containerSize) {
					const pos = e.getLocalPosition(container);
					const headerBottom = -node.containerSize.height / 2 + CONTAINER_HEADER_H;
					if (pos.y > headerBottom) return; // click in interior — let it bubble
				}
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

	/** The original 160×120 node rendering (icon + label + stats + queue bar). */
	private buildSimpleNode(container: Container, node: { id: string; type: NodeType; label: string }): void {
		const hw = NODE_WIDTH / 2;
		const hh = NODE_HEIGHT / 2;

		const body = new Graphics();
		body.roundRect(-hw, -hh, NODE_WIDTH, NODE_HEIGHT, CORNER_RADIUS);
		body.fill(COLORS.nodeFill);
		body.stroke({ color: COLORS.nodeStroke, width: 1.5 });
		container.addChild(body);

		const icon = new Graphics();
		icon.y = -40;  // above the label, in the simple-node icon area
		drawNodeIcon(icon, node.type, COLORS.textSecondary);
		container.addChild(icon);

		const label = new Text({ text: node.label, style: labelStyle });
		label.anchor.set(0.5, 0);
		label.y = -18;
		container.addChild(label);

		const statText = new Text({ text: '', style: statsStyle });
		statText.anchor.set(0.5, 0);
		statText.y = 2;
		container.addChild(statText);
		this.nodeStatTexts.set(node.id, statText);

		if (node.type !== 'internet') {
			const queueBar = new QueueBarVisual();
			container.addChild(queueBar.container);
			this.nodeQueueBars.set(node.id, queueBar);
		}
	}

	/**
	 * "Container" node rendering — a large bordered rectangle with a
	 * header bar across the top (label, type, key stats) and a clipped
	 * interior Container that sub-renderers attach into. Coordinates inside
	 * the interior are local to its top-left corner.
	 */
	private buildContainerNode(container: Container, node: import('../game/types').NodeDef): void {
		const dims = node.containerSize!;
		const hw = dims.width / 2;
		const hh = dims.height / 2;

		// Body
		const body = new Graphics();
		body.roundRect(-hw, -hh, dims.width, dims.height, CORNER_RADIUS);
		body.fill(COLORS.nodeFill);
		body.stroke({ color: COLORS.nodeStroke, width: 2 });
		container.addChild(body);

		// Header bar — rounded top corners, squared-off bottom (overlay rect
		// covers the bottom half of the rounded portion).
		const header = new Graphics();
		header.roundRect(-hw, -hh, dims.width, CONTAINER_HEADER_H, CORNER_RADIUS);
		header.rect(-hw, -hh + CORNER_RADIUS / 2, dims.width, CONTAINER_HEADER_H - CORNER_RADIUS / 2);
		header.fill(COLORS.headerBg);
		container.addChild(header);

		// Header divider
		const divider = new Graphics();
		divider.moveTo(-hw + 8, -hh + CONTAINER_HEADER_H);
		divider.lineTo(hw - 8, -hh + CONTAINER_HEADER_H);
		divider.stroke({ color: COLORS.nodeStroke, width: 1 });
		container.addChild(divider);

		// Icon (small, in the header)
		const iconContainer = new Container();
		iconContainer.x = -hw + 14;
		iconContainer.y = -hh + CONTAINER_HEADER_H / 2;
		const icon = new Graphics();
		// Container header places its icon at (0, 0) inside iconContainer
		// (which is positioned at the header). drawNodeIcon paints at the
		// graphics's local origin.
		drawNodeIcon(icon, node.type, COLORS.textSecondary);
		icon.scale.set(0.6); // smaller in the header
		iconContainer.addChild(icon);
		container.addChild(iconContainer);

		// Label
		const label = new Text({
			text: node.label,
			style: new TextStyle({ fontFamily: FONT_HEADING, fontSize: 13, fill: COLORS.textPrimary, fontWeight: '700' }),
		});
		label.anchor.set(0, 0.5);
		label.x = -hw + 28;
		label.y = -hh + CONTAINER_HEADER_H / 2;
		container.addChild(label);

		// Stats text (right-aligned in header)
		const statText = new Text({ text: '', style: statsStyle });
		statText.anchor.set(1, 0.5);
		statText.x = hw - 12;
		statText.y = -hh + CONTAINER_HEADER_H / 2;
		container.addChild(statText);
		this.nodeStatTexts.set(node.id, statText);

		// Interior: where sub-renderers (process pipelines, agent grid, etc.)
		// attach their content. Coordinates are local to top-left of interior.
		const interior = new Container();
		interior.x = -hw;
		interior.y = -hh + CONTAINER_HEADER_H;

		// Mask the interior to its bounds so sub-renderer overflow gets clipped.
		const interiorW = dims.width;
		const interiorH = dims.height - CONTAINER_HEADER_H;
		const mask = new Graphics();
		mask.rect(0, 0, interiorW, interiorH);
		mask.fill(0xffffff);
		interior.addChild(mask);
		interior.mask = mask;

		container.addChild(interior);
		this.nodeInteriors.set(node.id, { container: interior, width: interiorW, height: interiorH });

		// Phase 5.2: resolve slots from the registry schema and create a
		// Container per slot. Sub-renderers (ProcessRenderer, etc.) ask for
		// a specific slot via `getNodeSlot` instead of computing their own
		// bounds inline. Slot containers are positioned in interior-local
		// coords (origin at top-left of interior).
		const schema = getNodeSchema(node.type);
		if (schema?.slots) {
			const resolved = resolveSlots({ width: interiorW, height: interiorH }, schema.slots);
			const slotMap = new Map<string, { container: Container; bounds: ResolvedSlot['bounds'] }>();
			for (const [name, slot] of resolved) {
				const slotContainer = new Container();
				slotContainer.x = slot.bounds.x;
				slotContainer.y = slot.bounds.y;
				interior.addChild(slotContainer);
				slotMap.set(name, { container: slotContainer, bounds: slot.bounds });
			}
			this.nodeSlots.set(node.id, slotMap);
		}

		// Adapter visuals for each edge attached to this container node.
		// Added LAST so they render above body + interior content.
		this.buildContainerAdapters(container, node, hw, hh, interiorH);
	}

	/**
	 * Render an "adapter" circle for each edge endpoint on a container node.
	 *
	 * - External-facing (e.g., 10.0.0.2): straddles the LEFT BORDER of the
	 *   box, drawn above all other content with a queue ring overlay driven
	 *   by the server's compute queue.
	 * - Loopback (127.0.0.1): rendered INSIDE the interior near the bottom
	 *   edge, since it's localhost — the wire to the SQLite DB exits the
	 *   bottom of the box but the adapter visual stays inside.
	 */
	private buildContainerAdapters(
		container: Container,
		node: import('../game/types').NodeDef,
		hw: number,
		hh: number,
		interiorH: number,
	): void {
		const headerH = CONTAINER_HEADER_H;
		// Reserved bottom strip for the loopback adapter + DB visual.
		const pipelineH = Math.max(120, interiorH - (node.type === 'server' ? PIPELINE_BOTTOM_RESERVE : 0));
		const isLoopback = (ip: string) => ip === '127.0.0.1';

		// First pass: collect all boundary-adapter IPs so we can spread
		// multiple adapters evenly along the left edge instead of stacking
		// them at the same default Y.
		const boundaryIps: string[] = [];
		for (const edge of this.sim.edges) {
			let ip: string | null = null;
			if (edge.from === node.id) ip = edge.fromAdapterIp;
			else if (edge.to === node.id) ip = edge.toAdapterIp;
			if (!ip || isLoopback(ip)) continue;
			if (!this.needsBoundaryAdapter(node, ip)) continue;
			if (!boundaryIps.includes(ip)) boundaryIps.push(ip);
		}
		const boundaryDefaults = this.spreadAlongLeftEdge(boundaryIps.length, hw, hh, headerH, pipelineH, node.type);
		const boundaryDefaultByIp = new Map<string, { x: number; y: number }>();
		for (let i = 0; i < boundaryIps.length; i++) {
			boundaryDefaultByIp.set(boundaryIps[i], boundaryDefaults[i]);
		}

		for (const edge of this.sim.edges) {
			let attachedIp: string | null = null;
			let role: 'from' | 'to' | null = null;
			if (edge.from === node.id) { attachedIp = edge.fromAdapterIp; role = 'from'; }
			else if (edge.to === node.id) { attachedIp = edge.toAdapterIp; role = 'to'; }
			if (attachedIp === null || role === null) continue;

			if (isLoopback(attachedIp)) {
				// Loopback adapter — INSIDE the interior, in the reserved
				// bottom area between the pipelines and the embedded SQLite
				// node. Self-contained AdapterNode (no ring, vertical arrow
				// ↕). Tracked in `loopbackAdapters` so it can be a target
				// for renderer-level overlay Links (e.g. write/read drop)
				// AND so it can be free-dragged inside the container.
				const adapterY = -hh + headerH + pipelineH + 42;
				const adapter = new AdapterNode({ variant: 'loopback', ip: attachedIp });
				adapter.container.x = 0;
				adapter.container.y = adapterY;
				adapter.container.eventMode = 'static';
				adapter.container.cursor = 'grab';
				adapter.container.hitArea = new Rectangle(
					-ADAPTER_RADIUS, -ADAPTER_RADIUS,
					ADAPTER_RADIUS * 2, ADAPTER_RADIUS * 2,
				);
				container.addChild(adapter.container);
				this.canvas.adopt(adapter);
				const entry = {
					visual: adapter,
					serverId: node.id,
					ip: attachedIp,
					localPos: { x: 0, y: adapterY },
				};
				this.loopbackAdapters.set(`${node.id}|${attachedIp}`, entry);
				// Free-drag inside the container — the loopback isn't
				// pinned to the perimeter, the player slides it wherever
				// they want within the parent. The framework owns
				// pointer-event plumbing; the consumer (this block)
				// chooses the drag policy (spec §2.3 "Drag behaviour").
				adapter.container.on('pointerdown', (e: FederatedPointerEvent) => {
					this.draggingLoopback = entry;
					adapter.container.cursor = 'grabbing';
					e.stopPropagation();
				});

				// Loopback ethernet line — single line (no paired offset
				// since this isn't a network hop) connecting the loopback
				// AdapterNode (server side) to the partner sim node's own
				// edge-port Adapter (the SimEdgePortAdapter for the
				// SQLite end of e-server-db). Mounted inside the server's
				// container so it renders above the body fill (the
				// renderer's top-level edgeContainer is layered beneath
				// the node containers and would be hidden).
				const partnerEnd: 'from' | 'to' = role === 'from' ? 'to' : 'from';
				const partnerAdapter = this.simEdgeAdapter(edge.id, partnerEnd);
				const ethernet = new Link({
					adapters: [adapter, partnerAdapter],
					style: { color: COLORS.nodeStroke, width: 2, alpha: 0.7 },
				});
				container.addChild(ethernet.container);
				ethernet.recompute();
				this.edgeLinks.set(edge.id, ethernet);
			} else if (this.needsBoundaryAdapter(node, attachedIp)) {
				// External adapter — a draggable AdapterNode pinned to the
				// container's perimeter via a framework PerimeterMount.
				// Auto-materialised for EVERY non-loopback network edge that
				// lands on this container: the edge's adapter fields (ip /
				// speed / buffer) ARE a NIC, so its visual is derived from
				// the edge, never hand-declared. The wire is snapped onto
				// this circle in `resolveBoundaryAdapterPorts`.
				const defaultPos = boundaryDefaultByIp.get(attachedIp)
					?? { x: -hw, y: 0 };
				const key = `${node.id}|${attachedIp}`;
				if (this.boundaryAdapters.has(key)) continue;
				const boundaryAdapter = new AdapterNode({ variant: 'boundary', ip: attachedIp });
				const mount = new PerimeterMount<AdapterSnapshot>({
					visual: boundaryAdapter,
					parent: container,
					rect: { hw, hh },
					initial: defaultPos,
					hitRadius: ADAPTER_RADIUS,
					onChange: () => this.recomputePorts(),
					onDragStart: (m) => {
						this.draggingMount = m;
						this.draggingMountServerId = node.id;
					},
				});
				this.canvas.adopt(boundaryAdapter);
				this.boundaryAdapters.set(key, {
					mount,
					serverId: node.id,
					ip: attachedIp,
				});

				// Stub line (boundary adapter → server's shared Queue) is
				// built later in `buildPipelineOverlayLinks` so the queue's
				// NodePort Adapter exists by the time the framework Link is
				// constructed (ProcessRenderer mounts after this pass).
			}
		}
	}

	/**
	 * Distribute N points evenly along the left edge of a container,
	 * within the pipeline-area vertical band (so adapters sit aligned with
	 * the pipelines' rows, not in the storage strip below). Used as the
	 * initial position for multiple boundary adapters on the same server
	 * — the user can then drag each one wherever they like.
	 */
	private spreadAlongLeftEdge(
		count: number, hw: number, hh: number, headerH: number, pipelineH: number,
		_type: import('../game/types').NodeType,
	): { x: number; y: number }[] {
		const result: { x: number; y: number }[] = [];
		if (count <= 0) return result;
		const top = -hh + headerH;
		const bottom = top + pipelineH;
		const span = bottom - top;
		// Evenly partition the band into `count + 1` gaps so the first
		// adapter is below the top of the pipeline area and the last sits
		// above the bottom (rather than flush with the corners).
		for (let i = 0; i < count; i++) {
			const t = (i + 1) / (count + 1);
			result.push({ x: -hw, y: top + span * t });
		}
		return result;
	}

	/**
	 * Does this edge endpoint require an ethernet (NIC) adapter circle?
	 *
	 * THE RULE — and the whole point of deriving adapters from edges: any
	 * non-loopback network edge that lands on a container node gets a NIC,
	 * automatically. You cannot wire a server to the internet (or a LAN)
	 * and forget the adapter, because the adapter isn't something you
	 * declare — it's the visual face of the edge's own adapter fields
	 * (ip / speed / buffer), which every edge already carries.
	 *
	 * Two endpoints are excluded:
	 *  - Loopback (127.0.0.1): rendered as an interior adapter, not a
	 *    perimeter NIC — localhost has no physical network interface.
	 *  - The Internet container: it's the abstract "cloud" / traffic
	 *    source and shows no NIC of its own; the NIC belongs to whatever
	 *    machine connects TO it.
	 */
	private needsBoundaryAdapter(
		node: import('../game/types').NodeDef, ip: string,
	): boolean {
		if (ip === '127.0.0.1') return false;
		if (node.type === 'internet') return false;
		return true;
	}

	/** True if any boundary adapter has been mounted for this server. */
	private serverHasBoundaryAdapter(node: import('../game/types').NodeDef): boolean {
		return this.findBoundaryEntry(node.id) !== null;
	}

	/** Public accessor for sub-renderers (process pipelines, agent grid). */
	getNodeInterior(nodeId: string): { container: Container; width: number; height: number } | null {
		return this.nodeInteriors.get(nodeId) ?? null;
	}

	/**
	 * Public accessor for a named slot inside a container node. Returns the
	 * slot's Container (already positioned + sized to the slot's resolved
	 * bounds) plus the bounds themselves. Sub-renderers should prefer this
	 * over `getNodeInterior` so they get a region whose size matches their
	 * intended footprint (e.g. ProcessRenderer asks for the `'pipelines'`
	 * slot, not the whole interior).
	 */
	getNodeSlot(
		nodeId: string,
		slotName: string,
	): { container: Container; bounds: ResolvedSlot['bounds'] } | null {
		return this.nodeSlots.get(nodeId)?.get(slotName) ?? null;
	}

	// updateBoundaryAdapter is gone — the ring lives on the inner shared
	// AdapterNode inside ProcessRenderer (Phase 5.3). The ring updates
	// itself from `setQueueState` via updateNodeVisuals().

	/**
	 * For each server with a containerSize, derive its ProcessGraph and
	 * instantiate a ProcessRenderer that draws into the server node's
	 * `interior` Container. The renderer auto-fits the pipeline layout to
	 * the interior bounds.
	 */
	private mountServerProcessRenderers(): void {
		for (const node of this.sim.nodes) {
			if (node.type !== 'server' || !node.containerSize) continue;

			const graph = deriveProcessGraph(node, this.sim.edges);
			if (graph.pipelines.length === 0) continue;

			// Phase 5.2: mount ProcessRenderer into the server's `pipelines`
			// slot. The slot's bounds already exclude the storage reserve and
			// header, so we no longer compute pipelineHeight inline. Falls
			// back to the full interior for nodes without slot definitions
			// (defensive — every container in built-in-nodes.ts has slots).
			const pipelinesSlot = this.getNodeSlot(node.id, 'pipelines');
			let parent: Container;
			let bounds: { width: number; height: number };
			if (pipelinesSlot) {
				parent = pipelinesSlot.container;
				bounds = { width: pipelinesSlot.bounds.width, height: pipelinesSlot.bounds.height };
			} else {
				const interior = this.nodeInteriors.get(node.id);
				if (!interior) continue;
				const pipelineHeight = Math.max(120, interior.height - PIPELINE_BOTTOM_RESERVE);
				parent = interior.container;
				bounds = { width: interior.width, height: pipelineHeight };
			}

			// When the server has a draggable boundary adapter on its
			// perimeter, the inner shared adapter is redundant — the
			// boundary visual is the single NIC the player sees. Strip
			// it from the process graph rendering so the wire goes
			// straight from the boundary adapter to the Queue.
			const hasBoundary = this.serverHasBoundaryAdapter(node);
			const pr = new ProcessRenderer(
				parent,
				this.app.ticker,
				graph,
				bounds,
				{ showLiveDots: true, canvas: this.canvas },
			);
			this.serverProcessRenderers.set(node.id, pr);

			// Build the trigger lookup once per server (mirrors NodePopup's pump).
			const lookup = new Map<string, string>();
			for (const p of graph.pipelines) {
				lookup.set(`${p.trigger.httpMethod}|${p.trigger.endpoint}`, p.ruleId);
			}
			this.serverTriggerLookups.set(node.id, lookup);

			// Build renderer-level overlay Links per pipeline so the
			// response leg lands on the *boundary* adapter (not the inner
			// queue) and the DB-op leg drops down to the loopback adapter.
			// These are spec-level visual lines that the consumer adds on
			// top of the pipeline rendering — they don't touch sim state.
			if (hasBoundary) this.buildPipelineOverlayLinks(node.id, graph.pipelines);
		}
	}

	/**
	 * Re-resolve every framework Link this renderer manages. Each Link
	 * decides for itself whether its endpoints are positioned and either
	 * redraws or hides. Cheap — pure pointer arithmetic per Link.
	 */
	private updateLinks(): void {
		for (const link of this.links.values()) link.recompute();
	}

	/**
	 * Build the per-pipeline renderer-level overlay Links for a server:
	 *   - Each pipeline's `send-ok` → boundary adapter (response leg out
	 *     of the server, replacing the deleted relay→adapter line).
	 *   - Each pipeline's `send-query` (Write/Read) bottom → loopback
	 *     adapter (visualises the DB hop through 127.0.0.1).
	 *
	 * Both Links are spec-level framework Links parented at world level
	 * so they track the boundary/loopback adapters even when the server
	 * is dragged or the user repositions the adapters.
	 */
	private buildPipelineOverlayLinks(
		serverId: string,
		pipelines: import('./process-renderer-types').PipelineDef[],
	): void {
		const boundary = this.findBoundaryEntry(serverId);
		const loopback = this.findLoopbackEntry(serverId);
		const pr = this.serverProcessRenderers.get(serverId);
		if (!pr) return;
		const STYLE = { color: 0xc0c8d0, width: 1.5 };

		// Stub line: boundary adapter → server's shared Queue (left port).
		// Created once per boundary mount, after the ProcessRenderer has
		// mounted so the queue's NodePort exists as a framework Adapter.
		if (boundary) {
			const queueAdapter = pr.getPortAdapter('__shared__queue', 'left');
			if (queueAdapter) {
				const stub = new Link({
					adapters: [boundary.mount.visual as Adapter, queueAdapter],
					style: STYLE,
				});
				this.worldContainer.addChild(stub.container);
				stub.recompute();
				this.links.set(`stub:${serverId}|${boundary.ip}`, stub);
			}
		}

		for (const pipeline of pipelines) {
			const sendOkId = pipeline.nodes.find((n) => n.type === 'ok')?.id;
			// "Write/Read" — `send` for external-DB pipelines, `embedded-db`
			// for loopback pipelines. Either way the visible bottom port
			// drops to the loopback adapter.
			const writeReadId = pipeline.nodes.find(
				(n) => n.type === 'send' || n.type === 'embedded-db',
			)?.id;

			// Response leg: send-ok right port → boundary AdapterNode.
			if (boundary && sendOkId) {
				const sendOkAdapter = pr.getPortAdapter(sendOkId, 'right');
				if (sendOkAdapter) {
					const link = new Link({
						adapters: [sendOkAdapter, boundary.mount.visual as Adapter],
						style: STYLE,
					});
					this.worldContainer.addChild(link.container);
					link.recompute();
					this.links.set(`response:${serverId}|${pipeline.ruleId}`, link);
				}
			}

			// DB-op leg: write/read bottom port → loopback AdapterNode.
			if (loopback && writeReadId) {
				const dbAdapter = pr.getPortAdapter(writeReadId, 'bottom');
				if (dbAdapter) {
					const link = new Link({
						adapters: [dbAdapter, loopback.visual],
						style: STYLE,
					});
					this.worldContainer.addChild(link.container);
					link.recompute();
					this.links.set(`dbop:${serverId}|${pipeline.ruleId}`, link);
				}
			}
		}
	}

	/** Look up the loopback-adapter entry for a server. */
	private findLoopbackEntry(serverId: string):
		| { visual: AdapterNode; serverId: string; ip: string; localPos: { x: number; y: number } }
		| null {
		for (const entry of this.loopbackAdapters.values()) {
			if (entry.serverId === serverId) return entry;
		}
		return null;
	}

	/** Look up the boundary-adapter entry for a server. O(boundaryAdapters). */
	private findBoundaryEntry(serverId: string):
		{ mount: PerimeterMount<AdapterSnapshot>; serverId: string; ip: string } | null {
		for (const entry of this.boundaryAdapters.values()) {
			if (entry.serverId === serverId) return entry;
		}
		return null;
	}

	/**
	 * Push the server's compute queue ratio into its boundary adapter so
	 * the ring redraws. Called from updateServerLiveTasks each tick.
	 */
	private updateBoundaryAdapter(serverId: string, ratio: number): void {
		const entry = this.findBoundaryEntry(serverId);
		if (entry) entry.mount.updateVisual({ queueRatio: ratio });
	}

	/**
	 * Mount the inline switchboard renderer on the internet node (if it has a
	 * containerSize). Called by the page after constructing the AgentSimulation
	 * and frontend. Idempotent — destroys any previously mounted instance so
	 * scenario reloads stay clean.
	 */
	mountInternetBoxRenderer(agentSim: AgentSimulation, frontend: AgentBackend): void {
		if (this.internetBoxRenderer) {
			try { this.internetBoxRenderer.destroy(); } catch (e) { console.warn('internet-box destroy', e); }
			this.internetBoxRenderer = null;
		}
		const slot = this.resolveInternetBodySlot();
		if (!slot) return;
		this.internetBoxRenderer = new InternetBoxRenderer(
			slot.parent,
			this.app.ticker,
			agentSim,
			frontend,
			slot.bounds,
		);
	}

	/**
	 * Mount the user-population renderer (emoji faces) on the internet node
	 * for UserManager-driven scenarios. The non-agent counterpart to
	 * `mountInternetBoxRenderer` — same slot, same lifecycle. Idempotent.
	 */
	mountUserPopulationRenderer(getSnapshot: () => UserPopulationMember[]): void {
		if (this.userPopulationRenderer) {
			try { this.userPopulationRenderer.destroy(); } catch (e) { console.warn('user-pop destroy', e); }
			this.userPopulationRenderer = null;
		}
		const slot = this.resolveInternetBodySlot();
		if (!slot) return;
		this.userPopulationRenderer = new UserPopulationRenderer(
			slot.parent,
			this.app.ticker,
			getSnapshot,
			slot.bounds,
		);
	}

	/**
	 * Resolve the internet node's `body` slot Container + bounds (falls back
	 * to the full interior). Shared by the agent grid and user-population
	 * renderers so both mount into the same region.
	 */
	private resolveInternetBodySlot(): { parent: Container; bounds: { width: number; height: number } } | null {
		const internet = this.sim.nodes.find((n) => n.type === 'internet' && n.containerSize);
		if (!internet) return null;
		const bodySlot = this.getNodeSlot(internet.id, 'body');
		const parent = bodySlot?.container ?? this.nodeInteriors.get(internet.id)?.container;
		if (!parent) return null;
		if (bodySlot) return { parent, bounds: { width: bodySlot.bounds.width, height: bodySlot.bounds.height } };
		const i = this.nodeInteriors.get(internet.id);
		return i ? { parent, bounds: { width: i.width, height: i.height } } : null;
	}

	/**
	 * Per-frame: snapshot the walker for each server-with-pipelines and
	 * push the resulting per-packet positions into its ProcessRenderer.
	 * The walker advances dots on links by wall-time at private link
	 * speeds, so two dots on the same link always move at the same
	 * pixels-per-second regardless of CPU concurrency.
	 */
	private updateServerLiveTasks(): void {
		const flashNow = performance.now();
		const FLASH_DECAY_MS = 220;
		for (const [nodeId, pr] of this.serverProcessRenderers) {
			const gameNode = this.sim.getGameNode(nodeId);
			const states: LiveTaskState[] = [];
			if (gameNode && hasWalker(gameNode)) {
				const snap = gameNode.walker.getSnapshot();
				for (const p of snap.packets) {
					if (!p.ruleId) continue;
					states.push({
						taskId: p.id,
						ruleId: p.ruleId,
						segmentIndex: 0,
						progressInSegment: progressFromWalkerEntity(p.currentEntityId, p.progress),
						phase:
							p.state === 'waiting'
								? 'waiting'
								: p.currentEntityId.endsWith('::ok')
									? 'respond'
									: 'parse',
						entityId: p.currentEntityId,
						entityKind: p.currentEntityKind,
						elapsedMsOnEntity: p.elapsedMsOnEntity,
						predictedRemainingMs: p.predictedRemainingMs,
						packetPurpose: p.purpose,
					});

					// Bump overlay-link flash deadlines based on which
					// walker entity the packet sits on. The overlay legs
					// (boundary stub, db dispatch, response leg) live in
					// the GameRenderer outside the ProcessRenderer's
					// internal pipeline, so we drive their flashes here.
					const eid = p.currentEntityId;
					const until = flashNow + FLASH_DECAY_MS;
					if (eid.endsWith('::queue') || eid.endsWith('::link0')) {
						for (const k of this.links.keys()) {
							if (k.startsWith(`stub:${nodeId}|`)) {
								this.bumpOverlayFlash(k, until);
							}
						}
					}
					// dbop leg flashes in three cases — it's lit any time
					// data is on it, in either direction:
					//   - async waiting (state='waiting')
					//   - direct/sync dispatching (cyclesRemaining =
					//     Infinity → predictedRemainingMs is non-finite)
					//   - returning (response just arrived, walker meta
					//     is now query_response / write_ack)
					if (eid.endsWith('::db')) {
						const dispatching = p.state === 'waiting'
							|| (p.predictedRemainingMs !== null
								&& !Number.isFinite(p.predictedRemainingMs));
						const returning = p.purpose === 'query_response'
							|| p.purpose === 'write_ack';
						if (dispatching || returning) {
							this.bumpOverlayFlash(`dbop:${nodeId}|${p.ruleId}`, until);
						}
					}
					if (eid.endsWith('::link2') || eid.endsWith('::ok')) {
						this.bumpOverlayFlash(`response:${nodeId}|${p.ruleId}`, until);
					}
				}
			}
			pr.setLiveTasks(states);

			// Push queue state into the renderer so the adapter ring + queue
			// node fill stay in sync with the simulator's compute engine.
			// Uses a lightweight getter (no history-array copies) since this
			// runs every frame.
			if (gameNode && 'getQueueState' in gameNode) {
				const qs = (gameNode as { getQueueState: () => { depth: number; maxSlots: number } })
					.getQueueState();
				const ratio = qs.maxSlots > 0 ? qs.depth / qs.maxSlots : 0;
				pr.setQueueState(ratio, qs.depth);
				// Drive the boundary adapter's queue-fill ring with the
				// same ratio.
				this.updateBoundaryAdapter(nodeId, ratio);
			}
			// Push current cpuSpeed so each compute node's cycle/latency
			// badge stays accurate as the player adjusts the slider.
			const cpuSpeed = (gameNode as { compute?: { cpuSpeed: number } } | undefined)?.compute?.cpuSpeed;
			if (cpuSpeed !== undefined) pr.setComputeContext(cpuSpeed);
		}
		// Re-resolve every managed framework Link in one pass — keeps
		// boundary-adapter stubs correct after server/adapter drags or
		// process-renderer reflow.
		this.updateLinks();
		// Apply the overlay-link flash deadlines bumped above. Links
		// without an active flash get setHighlight(null) so the base
		// stroke comes back.
		this.updateOverlayLinkFlashes(flashNow, FLASH_DECAY_MS);
	}

	private bumpOverlayFlash(key: string, until: number): void {
		const cur = this.overlayLinkFlashUntil.get(key) ?? 0;
		if (until > cur) this.overlayLinkFlashUntil.set(key, until);
	}

	/**
	 * Apply current overlay-link flash deadlines to the framework Links.
	 * Links with `until > now` get a red highlight whose alpha decays
	 * linearly with remaining time; expired entries get
	 * `setHighlight(null)` and are dropped.
	 */
	private updateOverlayLinkFlashes(now: number, decayMs: number): void {
		const FLASH_COLOR = 0xff5252;
		const FLASH_WIDTH = 3.5;
		const expired: string[] = [];
		for (const [key, until] of this.overlayLinkFlashUntil) {
			const link = this.links.get(key);
			if (!link) {
				expired.push(key);
				continue;
			}
			if (until <= now) {
				link.setHighlight(null);
				expired.push(key);
				continue;
			}
			const remaining = until - now;
			const intensity = Math.max(0, Math.min(1, remaining / decayMs));
			link.setHighlight({
				color: FLASH_COLOR,
				width: FLASH_WIDTH,
				alpha: 0.35 + 0.55 * intensity,
			});
		}
		for (const k of expired) this.overlayLinkFlashUntil.delete(k);
	}

	selectNode(nodeId: string | null): void {
		if (this.selectedNodeId) {
			this.updateNodeBorder(this.selectedNodeId, false);
		}
		this.selectedNodeId = nodeId;
		if (nodeId) {
			this.updateNodeBorder(nodeId, true);
		}
		this.onNodeSelect?.(nodeId);
	}

	private updateNodeBorder(nodeId: string, selected: boolean): void {
		const container = this.nodeContainers.get(nodeId);
		if (!container) return;
		const node = this.sim.nodes.find((n) => n.id === nodeId);
		if (!node) return;
		const dims = getNodeDims(node);
		const isContainer = !!node.containerSize;
		const body = container.getChildAt(0) as Graphics;
		const hw = dims.width / 2;
		const hh = dims.height / 2;
		body.clear();
		body.roundRect(-hw, -hh, dims.width, dims.height, CORNER_RADIUS);
		body.fill(COLORS.nodeFill);
		body.stroke({
			color: selected ? COLORS.textPrimary : COLORS.nodeStroke,
			width: selected ? (isContainer ? 3 : 2) : (isContainer ? 2 : 1.5),
		});
	}

	// drawIcon moved to framework/node-icons.ts (Phase 4.2). Callers use
	// drawNodeIcon(graphics, type, color) directly. The icons module is
	// the single source of truth for per-NodeType glyphs — adding a new
	// node type means adding an entry there, not editing a switch here.

	// ─── Render ───

	private render(): void {
		this.updatePortPositions();
		this.drawDots();
		this.updateNodeStats();
		this.updateQueueBars();
		this.updateEdgeLabels();
		this.emitStats();
	}

	private buildPorts(): void {
		for (const edge of this.sim.edges) {
			const fromNode = this.sim.nodes.find((n) => n.id === edge.from);
			const toNode = this.sim.nodes.find((n) => n.id === edge.to);
			// On container-sized nodes (Moonberry Pi, Internet) the entry
			// adapter is rendered as a *bigger* visual element inside the box
			// (e.g., the 10.0.0.2 ring + queue-buffer chain on the server).
			// Suppressing the small port circle here unifies the look — the
			// wire visually terminates at the inner adapter.
			const fromHidden = !!fromNode?.containerSize;
			const toHidden = !!toNode?.containerSize;

			const fromPort = this.createPortContainer(edge.fromAdapterIp, fromHidden);
			this.portGraphics.addChild(fromPort);
			this.portContainers.set(`${edge.id}-from`, fromPort);

			const toPort = this.createPortContainer(edge.toAdapterIp, toHidden);
			this.portGraphics.addChild(toPort);
			this.portContainers.set(`${edge.id}-to`, toPort);
		}
	}

	private createPortContainer(ip: string, hideVisual = false): Container {
		const c = new Container();
		c.eventMode = 'static';
		c.cursor = 'pointer';

		// Visible circle is hidden on container-node boundaries since the
		// in-box adapter takes over the role. We still keep the (transparent)
		// hit area so adapter-click for tooltips works at the boundary.
		if (!hideVisual) {
			const circle = new Graphics();
			circle.circle(0, 0, PORT_RADIUS);
			circle.fill(COLORS.port);
			circle.stroke({ color: COLORS.portStroke, width: 1 });
			c.addChild(circle);
		}

		// Larger hit area
		const hit = new Graphics();
		hit.circle(0, 0, 12);
		hit.fill({ color: 0x000000, alpha: 0.001 });
		c.addChild(hit);

		c.on('pointerdown', (e) => {
			e.stopPropagation();
			const screen = this.worldToScreen(c.x, c.y);
			const bounds = this.app.canvas.getBoundingClientRect();
			this.onAdapterClick?.(ip, bounds.left + screen.x, bounds.top + screen.y);
		});

		return c;
	}

	private updatePortPositions(): void {
		for (const edge of this.sim.edges) {
			const fromNode = this.sim.nodes.find((n) => n.id === edge.from)!;
			const toNode = this.sim.nodes.find((n) => n.id === edge.to)!;

			const fp = this.getPort(edge.id, 'from', fromNode);
			const tp = this.getPort(edge.id, 'to', toNode);

			const fromC = this.portContainers.get(`${edge.id}-from`);
			if (fromC) { fromC.x = fp.x; fromC.y = fp.y; }

			const toC = this.portContainers.get(`${edge.id}-to`);
			if (toC) { toC.x = tp.x; toC.y = tp.y; }
		}
	}

	/** Get or create a pooled dot container */
	private getDotFromPool(): Container {
		if (this.dotPoolIndex < this.dotPool.length) {
			const c = this.dotPool[this.dotPoolIndex++];
			c.visible = true;
			return c;
		}
		// Create new dot container with Graphics children
		const c = new Container();
		const dot = new Graphics();
		dot.circle(0, 0, DOT_RADIUS);
		dot.fill({ color: 0x1b2332, alpha: 0.55 });
		c.addChild(dot);

		const hitArea = new Graphics();
		hitArea.circle(0, 0, 10);
		hitArea.fill({ color: 0x000000, alpha: 0.001 });
		hitArea.eventMode = 'static';
		hitArea.cursor = 'pointer';
		c.addChild(hitArea);

		this.dotContainer.addChild(c);
		this.dotPool.push(c);
		this.dotPoolIndex++;
		return c;
	}

	private drawDots(): void {
		// Reset pool index — reuse existing objects
		this.dotPoolIndex = 0;

		// Build edge lookup once
		const edgeMap = new Map(this.sim.edges.map((e) => [e.id, e]));

		for (const pkt of this.sim.packets) {
			const edge = edgeMap.get(pkt.edgeId);
			if (!edge) continue;

			const link = this.edgeLinks.get(edge.id);
			if (!link) continue;
			const point = link.pointAt(pkt.progress, { direction: pkt.direction });

			const c = this.getDotFromPool();
			c.x = point.x;
			c.y = point.y;

			// Update dot color (child 0 is the visible dot)
			const dot = c.getChildAt(0) as Graphics;
			const color = getPacketColor(pkt.meta);
			dot.clear();
			dot.circle(0, 0, DOT_RADIUS);
			dot.fill({ color, alpha: 0.55 });

			// Update hit area click handler (child 1)
			const hitArea = c.getChildAt(1) as Graphics;
			hitArea.removeAllListeners();
			const capturedPkt = pkt;
			const capturedX = point.x;
			const capturedY = point.y;
			hitArea.on('pointerdown', (e: Event) => {
				(e as any).stopPropagation();
				const screen = this.worldToScreen(capturedX, capturedY);
				const bounds = this.app.canvas.getBoundingClientRect();
				this.onPacketClick?.(capturedPkt, bounds.left + screen.x, bounds.top + screen.y);
			});
		}

		// Hide unused pool entries
		for (let i = this.dotPoolIndex; i < this.dotPool.length; i++) {
			this.dotPool[i].visible = false;
		}
	}

	/**
	 * Generic spawn: coalesce into a same-key bubble if one is still young,
	 * otherwise create a new one. Returns true if a fresh bubble was
	 * created, false if it merged into an existing one — callers use this
	 * to gate one-shot side effects (sound, haptics) on visible spawns.
	 */
	private spawnBubble(opts: {
		key: string;
		anchor: () => { x: number; y: number } | null;
		formatLabel: (count: number) => string;
		bgColor: number;
	}): boolean {
		for (let i = this.bubbles.length - 1; i >= 0; i--) {
			const b = this.bubbles[i];
			if (b.key === opts.key && b.age < BUBBLE_COALESCE_MS) {
				b.count++;
				b.age = 0;
				this.redrawBubble(b);
				return false;
			}
		}

		const c = new Container();
		const bg = new Graphics();
		const text = new Text({ text: '', style: bubbleStyle });
		text.anchor.set(0.5, 0.5);
		c.addChild(bg);
		c.addChild(text);
		this.bubbleContainer.addChild(c);

		const bubble: Bubble = {
			container: c, bg, text,
			key: opts.key, anchor: opts.anchor,
			formatLabel: opts.formatLabel, bgColor: opts.bgColor,
			count: 1, age: 0,
		};
		this.redrawBubble(bubble);
		this.bubbles.push(bubble);
		return true;
	}

	/**
	 * Real-ms interval between accepted sound plays for an event stream.
	 *
	 * Cadence scales with `timeScale × 10` plays per real-second — i.e. at
	 * 1× sim speed the player hears at most ~10 clicks/sec for a sustained
	 * burst, at 4× ~40/sec, at 16× ~160/sec. Pause (`timeScale === 0`)
	 * returns Infinity, which `playSfxThrottled` interprets as "fully
	 * suppressed" — silence while the sim is paused.
	 *
	 * Why per-real-second and not per-event: a saturation burst can dump
	 * thousands of drops in a single frame; gating by event count would
	 * still produce a single blip. Gating by real-time spreads the
	 * cadence over the burst, so 3000 drops becomes a continuous machine-
	 * gun click rather than one coalesced "thunk".
	 */
	private getSfxInterval(): number {
		const ts = this.timeScale;
		if (ts <= 0) return Infinity;
		return 1000 / (ts * 10);
	}

	/**
	 * Drop bubble at a node that refused a packet (queue full, thread cap,
	 * no routing match, etc.). Anchors top-left of the node so it doesn't
	 * collide with the top-right success/timeout bubbles.
	 */
	private spawnNodeDropBubble(nodeId: string): void {
		this.spawnBubble({
			key: `nodeDrop:${nodeId}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				if (!c) return null;
				const node = this.sim.nodes.find((n) => n.id === nodeId);
				const dims = node ? getNodeDims(node) : { width: NODE_WIDTH, height: NODE_HEIGHT };
				// Top-left of the node's actual bounds — anchored OUTSIDE the
				// box on container-sized nodes so the bubble doesn't disappear
				// inside the server's interior content.
				return { x: c.x - dims.width / 2 + 12, y: c.y - dims.height / 2 - 4 };
			},
			formatLabel: (n) => (n === 1 ? 'DROP' : `${n}× DROP`),
			bgColor: BUBBLE_RED,
		});
		// Sounds are rate-limited per real-second instead of gated on
		// `wasNew` — under heavy saturation we want the player to *hear*
		// the activity at a controlled cadence, not a single coalesced
		// click. See `getSfxInterval` for the scaling rule.
		playSfxThrottled('error', this.getSfxInterval());
	}

	/**
	 * Spawn a drop bubble anchored at the *actual* drop site inside a server's
	 * pipeline canvas — the queue node for `compute_full`, the rule's trigger
	 * for `thread_cap`. Falls back to top-left of the server box if the
	 * targeted process node isn't found.
	 */
	private spawnComputeDropBubble(info: { nodeId: string; reason: 'thread_cap' | 'compute_full'; ruleId?: string }): void {
		const { nodeId, reason, ruleId } = info;
		const pr = this.serverProcessRenderers.get(nodeId);
		// Pick the target process node by reason.
		const targetProcessNodeId = reason === 'thread_cap' && ruleId
			? `${ruleId}__trigger`
			: '__shared__queue';
		const label = reason === 'thread_cap' ? 'THREAD CAP' : 'QUEUE FULL';

		this.spawnBubble({
			key: `nodeDrop:${nodeId}:${reason}:${ruleId ?? ''}`,
			anchor: () => {
				if (pr) {
					const wp = pr.getNodeWorldPos(targetProcessNodeId);
					if (wp) return { x: wp.x, y: wp.y - 18 };
				}
				// Fallback: top-left of the server container.
				const c = this.nodeContainers.get(nodeId);
				if (!c) return null;
				const node = this.sim.nodes.find((n) => n.id === nodeId);
				const dims = node ? getNodeDims(node) : { width: NODE_WIDTH, height: NODE_HEIGHT };
				return { x: c.x - dims.width / 2 + 12, y: c.y - dims.height / 2 - 4 };
			},
			formatLabel: (n) => (n === 1 ? label : `${n}× ${label}`),
			bgColor: BUBBLE_RED,
		});
		playSfxThrottled('error', this.getSfxInterval());
	}

	/** Drop bubble at the adapter port that refused a packet. */
	private spawnDropBubble(edgeId: string, role: 'from' | 'to'): void {
		const portKey = `${edgeId}-${role}`;
		this.spawnBubble({
			key: `drop:${portKey}`,
			anchor: () => {
				const p = this.portContainers.get(portKey);
				return p ? { x: p.x, y: p.y + BUBBLE_PORT_OFFSET_Y } : null;
			},
			formatLabel: (n) => `${n} Drop`,
			bgColor: BUBBLE_RED,
		});
		playSfxThrottled('error', this.getSfxInterval());
	}

	/**
	 * Success bubble at the top-right of the node that just received a
	 * fulfilled response (the internet node, in practice). Coalesces by
	 * status so 200s and 404s in the same burst stay separate. Sound is
	 * rate-limited rather than gated on `wasNew` so big bursts read as a
	 * machine-gun click instead of a single thunk.
	 */
	private spawnRequestBubble(nodeId: string, status: number): void {
		const sfxInterval = this.getSfxInterval();
		const playStatusSfx = () => {
			if (status >= 200 && status < 300) playSfxThrottled('200_notif', sfxInterval);
			else if (status >= 400 && status < 500) playSfxThrottled('404', sfxInterval);
		};

		// When the inline InternetBoxRenderer is mounted on this node, it
		// spawns per-agent bubbles directly at each agent's grid position.
		// The center-anchored bubble would be a redundant + misleading
		// visual ("the whole internet succeeded" vs. "this agent's call did").
		const isInternetWithIBR = this.internetBoxRenderer
			&& this.sim.nodes.find((n) => n.id === nodeId)?.type === 'internet';
		if (isInternetWithIBR) {
			playStatusSfx();
			return;
		}
		this.spawnBubble({
			key: `ok:${nodeId}:${status}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				return c ? { x: c.x + NODE_WIDTH / 2 - 8, y: c.y - NODE_HEIGHT / 2 + 8 } : null;
			},
			formatLabel: (n) => (n === 1 ? `${status}` : `${n}× ${status}`),
			bgColor: statusBubbleColor(status),
		});
		playStatusSfx();
	}

	/**
	 * Timeout bubble at the internet node — fires when a user gives up
	 * waiting for a response. Reuses the 404 sound for now (no dedicated
	 * timeout sfx yet). Coalesces so a burst becomes "5× Timeout".
	 */
	private spawnTimeoutBubble(nodeId: string): void {
		this.spawnBubble({
			key: `timeout:${nodeId}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				return c ? { x: c.x + NODE_WIDTH / 2 - 8, y: c.y - NODE_HEIGHT / 2 + 8 } : null;
			},
			formatLabel: (n) => (n === 1 ? 'Timeout' : `${n}× Timeout`),
			bgColor: BUBBLE_RED,
		});
		playSfxThrottled('404', this.getSfxInterval());
	}

	/**
	 * Bubble container scale grows logarithmically with the coalesced count
	 * — small at "1", big at "1000+", capped at 3× so a sustained burst
	 * doesn't swallow the screen. Logarithmic is the right curve for two
	 * reasons:
	 *   - The eye's sense of "urgency" is closer to log than linear; going
	 *     from 1 → 10 should feel as significant as 100 → 1000.
	 *   - At very high counts (saturation) the bubble plateaus, so the
	 *     player knows "things are bad" without the visual exploding.
	 */
	private static bubbleScaleForCount(count: number): number {
		if (count <= 1) return 1;
		return 1 + Math.min(2, Math.log10(count) * 0.4);
	}

	private redrawBubble(b: Bubble): void {
		b.text.text = b.formatLabel(b.count);
		const padX = 7;
		const padY = 3;
		const w = b.text.width + padX * 2;
		const h = b.text.height + padY * 2;
		// Pill shape: corner radius = half the height makes the ends fully
		// rounded regardless of label length.
		const radius = h / 2;

		b.bg.clear();
		b.bg.roundRect(-w / 2, -h / 2, w, h, radius);
		b.bg.fill({ color: b.bgColor });

		// Scale the whole container so the bubble grows with the urgency.
		// Cheap: a single scalar set; PixiJS multiplies it into the
		// transform without re-rasterizing the bg or text.
		const s = GameRenderer.bubbleScaleForCount(b.count);
		b.container.scale.set(s);
	}

	/**
	 * Animate active bubbles: float up, fade out, retire when expired.
	 * In-place compaction (writeIdx) keeps the array allocation-free.
	 * Driven by sim-time dt so pause/timescale carry through.
	 */
	private updateBubbles(simDtMs: number): void {
		if (this.bubbles.length === 0) return;

		let writeIdx = 0;
		for (let i = 0; i < this.bubbles.length; i++) {
			const b = this.bubbles[i];
			b.age += simDtMs;

			const anchor = b.age < BUBBLE_TTL_MS ? b.anchor() : null;
			if (!anchor) {
				// Expired or anchor went away (scenario reload edge case).
				this.bubbleContainer.removeChild(b.container);
				b.container.destroy({ children: true });
				continue;
			}

			const t = b.age / BUBBLE_TTL_MS;
			b.container.x = anchor.x;
			b.container.y = anchor.y - BUBBLE_RISE_PX * t;
			// Hold full opacity for the first 70%, fade over the last 30%.
			b.container.alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;

			this.bubbles[writeIdx++] = b;
		}
		this.bubbles.length = writeIdx;
	}

	private updateNodeStats(): void {
		for (const node of this.sim.nodes) {
			const text = this.nodeStatTexts.get(node.id);
			if (!text) continue;

			// Mirror nodes pull live store stats from their referenced node.
			// Used for the freestanding "SQLite" visual on Moonberry Pi —
			// no traffic flows to it, so its own NodeStats are empty.
			if (node.mirrorsNodeId) {
				const target = this.sim.getGameNode(node.mirrorsNodeId);
				if (target && 'store' in target && (target as { store: { usedBytes: number; maxBytes: number; entryCount: number } | null }).store) {
					const s = (target as { store: { usedBytes: number; maxBytes: number; entryCount: number } }).store;
					text.text = `${s.usedBytes}/${s.maxBytes}B · ${s.entryCount} rows`;
				} else {
					text.text = '—';
				}
				continue;
			}

			const stats = this.sim.nodeStats.get(node.id);
			if (!stats) continue;

			if (node.type === 'internet') {
				text.text = `${this.sim.activeRequests} waiting · ${this.sim.totalTimedOut} timeout`;
			} else if (node.type === 'cache') {
				text.text = `${stats.throughput.toFixed(1)}/s · ${(stats.cacheHitRate * 100).toFixed(0)}% hit · ${stats.storeUsedBytes}/${stats.storeMaxBytes}B`;
			} else if (node.type === 'database') {
				const connInfo = stats.maxConnectionsLimit > 0 ? ` · ${stats.activeConnections}/${stats.maxConnectionsLimit} conn` : '';
				text.text = `${stats.throughput.toFixed(1)}/s · ${stats.storeUsedBytes}/${stats.storeMaxBytes}B${connInfo}`;
			} else {
				text.text = `${stats.throughput.toFixed(1)}/s · ${stats.totalDropped} drop`;
			}
		}
	}

	private updateQueueBars(): void {
		// QueueBarVisual.update owns the smoothing + fill + label. We just
		// dispatch the snapshot per node; each visual maintains its own
		// smoothedRatio across calls.
		for (const node of this.sim.nodes) {
			const bar = this.nodeQueueBars.get(node.id);
			if (!bar) continue;
			const stats = this.sim.nodeStats.get(node.id);
			if (!stats) continue;
			bar.update({ depth: stats.queueDepth, maxQueue: stats.maxQueue });
		}
	}

	private updateEdgeLabels(): void {
		for (const edge of this.sim.edges) {
			const label = this.edgeLabels.get(edge.id);
			if (!label) continue;
			const eStats = this.sim.edgeStats.get(edge.id);
			if (!eStats) continue;

			const link = this.edgeLinks.get(edge.id);
			if (!link) continue;
			const mid = link.centerlinePointAt(0.5);

			label.x = mid.x;
			label.y = mid.y + 18;

			const fSpd = eStats.fromAdapterSpeed >= 9999 ? '∞' : `${eStats.fromAdapterSpeed}`;
			const tSpd = eStats.toAdapterSpeed >= 9999 ? '∞' : `${eStats.toAdapterSpeed}`;
			const propagationMs = propagationMsFor(edge.linkType);
			const displayLatency = (propagationMs / DISPLAY_TIME_SCALE).toFixed(1);
			label.text = `${fSpd}↔${tSpd} B/s · ${eStats.packetsInTransit} pkt · ${displayLatency}ms`;
		}
	}

	private emitStats(): void {
		this.onStats?.({
			served: this.sim.totalServed,
			active: this.sim.activeRequests,
			avgLatency: Math.round(this.sim.avgLatency / DISPLAY_TIME_SCALE),
			timedOut: this.sim.totalTimedOut,
			dropped: this.sim.totalDropped,
			badLatency: this.sim.totalBadLatency,
			currentGeneratedRps: this.sim.currentGeneratedRps,
		});
	}

	destroy(): void {
		if (this.tickerFn) {
			this.app.ticker.remove(this.tickerFn);
			this.tickerFn = null;
		}
		// Tear down sub-renderers BEFORE clearing the stage so they detach
		// their ticker callbacks and stage handlers cleanly.
		for (const pr of this.serverProcessRenderers.values()) {
			try { pr.destroy(); } catch (e) { console.warn('process-renderer destroy', e); }
		}
		this.serverProcessRenderers.clear();
		this.serverTriggerLookups.clear();
		// Boundary adapters are children of their server's container, so
		// `stage.removeChildren()` below tears them down with the parent.
		// Links live on `worldContainer`; destroy them explicitly so the
		// underlying Connection containers are freed before the stage is
		// emptied.
		this.boundaryAdapters.clear();
		for (const link of this.links.values()) link.destroy();
		this.links.clear();
		if (this.internetBoxRenderer) {
			try { this.internetBoxRenderer.destroy(); } catch (e) { console.warn('internet-box destroy', e); }
			this.internetBoxRenderer = null;
		}
		if (this.userPopulationRenderer) {
			try { this.userPopulationRenderer.destroy(); } catch (e) { console.warn('user-pop destroy', e); }
			this.userPopulationRenderer = null;
		}
		this.app.stage.removeChildren();
	}
}
