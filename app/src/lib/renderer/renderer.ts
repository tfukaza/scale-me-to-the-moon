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
import { Connection } from './framework/connection';
import { AdapterNode, type AdapterSnapshot } from './framework/adapter-node';
import { QueueBarVisual } from './framework/queue-bar-visual';
import { drawNodeIcon } from './framework/node-icons';
import { CORNER_RADIUS } from './framework/visual-rules';
import { getNodeSchema, FALLBACK_SIMPLE_SCHEMA } from './framework/node-registry';
import { resolveSlots, type ResolvedSlot } from './framework/slots';
import './framework/built-in-nodes'; // populates the node registry
import { hasCompute } from '../game/nodes/guards';
import type { AgentSimulation } from '../agent-prototype/AgentSimulation';
import type { AgentBackend } from '../agent-prototype/agent-types';
import type { FederatedPointerEvent } from 'pixi.js';

const NODE_WIDTH = 160;
const NODE_HEIGHT = 120;
const DOT_RADIUS = 3;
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
	private adapterVisuals: Map<string, AdapterNode> = new Map();
	/** ProcessRenderer per server with a containerSize. Owns the inline pipeline canvas. */
	private serverProcessRenderers: Map<string, ProcessRenderer> = new Map();
	/**
	 * Per-server map of "trigger key" → ruleId, used by the live-task pump to
	 * translate ComputeEngine task packets into LiveTaskState entries.
	 */
	private serverTriggerLookups: Map<string, Map<string, string>> = new Map();
	/** InternetBoxRenderer for an internet node with a containerSize. */
	private internetBoxRenderer: InternetBoxRenderer | null = null;
	private edgeContainer: Container = new Container();
	private portGraphics: Container = new Container();
	private portContainers: Map<string, Container> = new Map();
	private edgeLabels: Map<string, Text> = new Map();
	private dotContainer: Container = new Container();
	private portPositions: Map<string, PortInfo> = new Map();
	private edgeConnections: Map<string, Connection> = new Map();
	private lastTime = 0;
	private tickerFn: (() => void) | null = null;

	// smoothedQueueRatios is gone — each QueueBarVisual maintains its own
	// smoothed ratio internally (Phase 4.2).

	/** Set right before ServerNode's generic `drop()` fires when a detailed
	 *  compute-drop event already placed the bubble at the actual site. */
	private skipNextNodeDropFor: string | null = null;

	/** Per-server "boundary adapter → queue" stub Graphics, redrawn each frame. */
	private boundaryStubConnections: Map<string, { forward: Connection; reverse: Connection }> = new Map();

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
		this.recomputePaths();
	}

	private recomputePaths(): void {
		const seen = new Set<string>();
		for (const edge of this.sim.edges) {
			const fpInfo = this.portPositions.get(`${edge.id}-from`);
			const tpInfo = this.portPositions.get(`${edge.id}-to`);
			if (!fpInfo || !tpInfo) continue;
			seen.add(edge.id);

			const existing = this.edgeConnections.get(edge.id);
			if (existing) {
				existing.update(fpInfo, tpInfo);
				continue;
			}
			const conn = new Connection({
				from: fpInfo,
				to: tpInfo,
				style: { color: COLORS.edgeLine, width: 1.5 },
				pair: { offset: LINE_OFFSET },
			});
			this.edgeContainer.addChild(conn.container);
			this.edgeConnections.set(edge.id, conn);
		}
		// Remove stale connections (edges that no longer exist).
		for (const [id, conn] of this.edgeConnections) {
			if (!seen.has(id)) {
				conn.destroy();
				this.edgeConnections.delete(id);
			}
		}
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

		// Pointermove: handles both node drag and pan
		this.app.stage.on('pointermove', (e: FederatedPointerEvent) => {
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
		// Pipeline area sits in the *upper* portion of the interior; the
		// boundary adapter aligns with the pipelines' vertical center, not
		// the full interior center, so the wire visually lands in the same
		// row as the trigger column.
		const pipelineH = Math.max(120, interiorH - (node.type === 'server' ? PIPELINE_BOTTOM_RESERVE : 0));
		const midY = -hh + headerH + pipelineH / 2;
		const isLoopback = (ip: string) => ip === '127.0.0.1';

		for (const edge of this.sim.edges) {
			let attachedIp: string | null = null;
			let role: 'from' | 'to' | null = null;
			if (edge.from === node.id) { attachedIp = edge.fromAdapterIp; role = 'from'; }
			else if (edge.to === node.id) { attachedIp = edge.toAdapterIp; role = 'to'; }
			if (attachedIp === null || role === null) continue;

			if (isLoopback(attachedIp)) {
				// Loopback adapter — INSIDE the interior, in the reserved
				// bottom area between the pipelines and the embedded SQLite
				// node. Drawn ABOVE the body and the wire's natural path so
				// the connection from triggers to DB reads as a single flow.
				// Self-contained AdapterNode (no ring, vertical arrow ↕) sized
				// identically to the boundary variant.
				const adapterY = -hh + headerH + pipelineH + 42;
				const adapter = new AdapterNode({ variant: 'loopback', ip: attachedIp });
				adapter.container.x = 0;
				adapter.container.y = adapterY;
				container.addChild(adapter.container);
				this.adapterVisuals.set(`${node.id}|${attachedIp}`, adapter);

				// Internal "loopback ethernet" line — visualizes the
				// e-server-db wire as a tidy local connection inside the box.
				// Goes from the adapter's bottom edge to the DB partner's top.
				const partnerId = role === 'from' ? edge.to : edge.from;
				const partner = this.sim.nodes.find((n) => n.id === partnerId);
				if (partner) {
					// Partner's container coords (DB is centered on its own
					// position, default node is 120 tall, so its top is -60).
					const partnerLocalX = partner.x - node.x;
					const partnerLocalY = (partner.y - node.y) - NODE_HEIGHT / 2;
					const loopback = new Connection({
						from: { x: 0, y: adapterY + 14, side: 'bottom' },
						to:   { x: partnerLocalX, y: partnerLocalY, side: 'top' },
						geometry: 'straight',
						style: { color: COLORS.nodeStroke, width: 2, alpha: 0.7 },
					});
					container.addChild(loopback.container);
				}
			} else {
				// External adapter — locked on the LEFT BORDER, straddling it,
				// with a queue ring driven by the server's compute engine.
				// Self-contained AdapterNode owns its circle, ring, label, and
				// arrow as children. The ring updates each frame from the
				// server's queue ratio via updateAdapterVisuals.
				const adapter = new AdapterNode({ variant: 'boundary', ip: attachedIp });
				adapter.container.x = -hw;
				adapter.container.y = midY;
				container.addChild(adapter.container);
				this.adapterVisuals.set(`${node.id}|${attachedIp}`, adapter);
			}
		}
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

	/**
	 * Push a fresh snapshot into the server's boundary AdapterNode so its
	 * queue ring redraws this frame. Replaces drawBoundaryAdapterRing —
	 * the ring is now a child of the AdapterNode container, not a
	 * separately-tracked Graphics in a Map.
	 */
	private updateBoundaryAdapter(nodeId: string, ratio: number): void {
		// Server can have multiple adapters (one per attached edge). Find
		// the one with variant='boundary' — that's the only ring-bearing
		// flavor today. Map is small (a handful of entries) so the linear
		// scan is fine.
		for (const [key, visual] of this.adapterVisuals) {
			if (visual.variant === 'boundary' && key.startsWith(`${nodeId}|`)) {
				visual.update({ queueRatio: ratio });
				return;
			}
		}
	}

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

			const pr = new ProcessRenderer(
				parent,
				this.app.ticker,
				graph,
				bounds,
				{ showLiveDots: true },
			);
			this.serverProcessRenderers.set(node.id, pr);

			// Build the trigger lookup once per server (mirrors NodePopup's pump).
			const lookup = new Map<string, string>();
			for (const p of graph.pipelines) {
				lookup.set(`${p.trigger.httpMethod}|${p.trigger.endpoint}`, p.ruleId);
			}
			this.serverTriggerLookups.set(node.id, lookup);
		}
	}

	/**
	 * Per-frame: route both the forward (boundary adapter → queue) and return
	 * (inner adapter → boundary) stub lines through the unified `Connection`
	 * primitive. Lazily creates Connection instances on first call (port
	 * positions need ProcessRenderer to have run at least once). Together
	 * with the connections drawn inside ProcessRenderer, this gives a
	 * continuous visual flow:
	 *   wire → 10.0.0.2 → queue → triggers → ... → relay → (back to) 10.0.0.2 → wire
	 *
	 * Will delete entirely in framework Phase 3 when the boundary stub
	 * becomes a regular declared edge.
	 */
	private updateBoundaryStubLine(serverId: string, pr: ProcessRenderer): void {
		const serverNode = this.sim.nodes.find((n) => n.id === serverId);
		if (!serverNode || !serverNode.containerSize) return;
		const queuePos = pr.getNodeWorldPos('__shared__queue');
		const innerAdapterPos = pr.getNodeWorldPos('__shared__adapter-in');
		if (!queuePos || !innerAdapterPos) return;

		const hw = serverNode.containerSize.width / 2;
		const midY = pipelineCenterY(serverNode.containerSize, serverNode.type);

		const boundaryRim = { x: -hw + 26, y: midY };
		const queueLocal = { x: queuePos.x - serverNode.x, y: queuePos.y - serverNode.y };
		const innerAdapterLocal = {
			x: innerAdapterPos.x - serverNode.x,
			y: innerAdapterPos.y - serverNode.y,
		};

		// Match the style of the pipeline's normal connection lines (process-
		// renderer.ts COLORS.connLine = 0xc0c8d0, width 1.5).
		const STYLE = { color: 0xc0c8d0, width: 1.5 };

		let stub = this.boundaryStubConnections.get(serverId);
		if (!stub) {
			stub = {
				forward: new Connection({
					from: { ...boundaryRim, side: 'right' },
					to:   { ...queueLocal, side: 'left' },
					style: STYLE,
				}),
				reverse: new Connection({
					from: { ...innerAdapterLocal, side: 'left' },
					to:   { ...boundaryRim, side: 'right' },
					style: STYLE,
				}),
			};
			const container = this.nodeContainers.get(serverId);
			if (container) {
				container.addChild(stub.forward.container);
				container.addChild(stub.reverse.container);
			}
			this.boundaryStubConnections.set(serverId, stub);
			return;
		}

		stub.forward.update(
			{ ...boundaryRim, side: 'right' },
			{ ...queueLocal, side: 'left' },
		);
		stub.reverse.update(
			{ ...innerAdapterLocal, side: 'left' },
			{ ...boundaryRim, side: 'right' },
		);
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
		const internet = this.sim.nodes.find((n) => n.type === 'internet' && n.containerSize);
		if (!internet) return;
		// Phase 5.2: prefer the internet's `body` slot. Falls back to the
		// full interior if the schema didn't declare a body slot.
		const bodySlot = this.getNodeSlot(internet.id, 'body');
		const parent = bodySlot?.container ?? this.nodeInteriors.get(internet.id)?.container;
		const bounds = bodySlot
			? { width: bodySlot.bounds.width, height: bodySlot.bounds.height }
			: (() => {
				const i = this.nodeInteriors.get(internet.id);
				return i ? { width: i.width, height: i.height } : null;
			})();
		if (!parent || !bounds) return;
		this.internetBoxRenderer = new InternetBoxRenderer(
			parent,
			this.app.ticker,
			agentSim,
			frontend,
			bounds,
		);
	}

	/**
	 * Per-frame: snapshot ComputeEngine tasks for each server-with-pipelines and
	 * push them into its ProcessRenderer. Mirrors the pump that used to live in
	 * NodePopup's $effect.
	 */
	private updateServerLiveTasks(): void {
		for (const [nodeId, pr] of this.serverProcessRenderers) {
			const lookup = this.serverTriggerLookups.get(nodeId);
			const gameNode = this.sim.getGameNode(nodeId);
			const states: LiveTaskState[] = [];
			if (lookup && gameNode && hasCompute(gameNode)) {
				for (const task of gameNode.compute.allTasks) {
					const meta = task.packet.meta;
					const triggerKey = `${meta.httpMethod}|${meta.endpoint}`;
					const ruleId = lookup.get(triggerKey);
					if (!ruleId) continue;
					const progress = task.totalCost > 0
						? Math.max(0, Math.min(1, 1 - task.cyclesRemaining / task.totalCost))
						: 0;
					states.push({
						taskId: task.id,
						ruleId,
						segmentIndex: 0,
						progressInSegment: progress,
						phase: task.phase,
					});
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
				// Boundary adapter ring on the server's box boundary.
				this.updateBoundaryAdapter(nodeId, ratio);
			}

			// Redraw the boundary-adapter → queue stub line. Per-frame so it
			// stays correct after Pixi transforms have been applied to the
			// pipeline canvas.
			this.updateBoundaryStubLine(nodeId, pr);

		}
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

			const conn = this.edgeConnections.get(edge.id);
			if (!conn) continue;
			const point = conn.pointAt(pkt.progress, pkt.direction);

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

			const conn = this.edgeConnections.get(edge.id);
			if (!conn) continue;
			const mid = conn.centerlinePointAt(0.5);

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
		for (const stub of this.boundaryStubConnections.values()) {
			stub.forward.destroy();
			stub.reverse.destroy();
		}
		this.boundaryStubConnections.clear();
		// Adapter NodeVisuals are children of their server's container, so the
		// stage.removeChildren() below tears them down with the parent. Just
		// clear the lookup map.
		this.adapterVisuals.clear();
		if (this.internetBoxRenderer) {
			try { this.internetBoxRenderer.destroy(); } catch (e) { console.warn('internet-box destroy', e); }
			this.internetBoxRenderer = null;
		}
		this.app.stage.removeChildren();
	}
}
