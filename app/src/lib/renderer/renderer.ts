import { Application, Graphics, Text, TextStyle, Container, TilingSprite, Rectangle } from 'pixi.js';
import { Simulation } from '../game/simulation-v2';
import { type Packet, type EdgeDef, getPacketColor, DISPLAY_TIME_SCALE } from '../game/types';
import { snapToGrid, computePortPositions, type PortInfo } from '../game/grid';
import { computeSimplePath, interpolatePolyline, offsetPolyline, segmentOffset, type Point } from '../game/polyline';
import { loadSfx, playSfx } from '../audio/sfx';
import type { FederatedPointerEvent } from 'pixi.js';

const NODE_WIDTH = 160;
const NODE_HEIGHT = 120;
const DOT_RADIUS = 3;
const GRID_SPACING = 20;
const QUEUE_BAR_WIDTH = 120;
const QUEUE_BAR_HEIGHT = 6;
const PORT_RADIUS = 5;
/** Perpendicular offset between the two lines (forward/reverse) of a connection */
const LINE_OFFSET = 5;
/** Radius for rounded corners on wire paths */
const CORNER_RADIUS = 4;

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
};

const FONT_HEADING = '"Space Mono", monospace';

const labelStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 14, fill: COLORS.textPrimary });
const statsStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 11, fill: COLORS.textDim });
const queueLabelStyle = new TextStyle({ fontFamily: FONT_HEADING, fontSize: 10, fill: COLORS.textDim });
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
	private nodeQueueBars: Map<string, { bg: Graphics; fill: Graphics; label: Text }> = new Map();
	private edgeGraphics: Graphics = new Graphics();
	private portGraphics: Container = new Container();
	private portContainers: Map<string, Container> = new Map();
	private edgeLabels: Map<string, Text> = new Map();
	private dotContainer: Container = new Container();
	private portPositions: Map<string, PortInfo> = new Map();
	private edgePaths: Map<string, Point[]> = new Map();
	private edgeForwardPaths: Map<string, Point[]> = new Map();
	private edgeReversePaths: Map<string, Point[]> = new Map();
	private lastTime = 0;
	private tickerFn: (() => void) | null = null;

	private smoothedQueueRatios: Map<string, number> = new Map();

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

	/** Time control: 0 = paused, 1 = normal, 2 = fast, 4 = faster */
	timeScale = 1;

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
		this.worldContainer.addChild(this.edgeGraphics);
		this.buildEdgeLabels();
		this.worldContainer.addChild(this.dotContainer);
		this.buildNodes();
		// Ports render on top of nodes
		this.worldContainer.addChild(this.portGraphics);
		this.buildPorts();
		this.recomputePorts();
		// Notification bubbles float above everything else
		this.worldContainer.addChild(this.bubbleContainer);

		// Subscribe to sim events. Re-bound on scenario reload because
		// +page.svelte builds a new GameRenderer + Simulation each time.
		this.sim.onAdapterDrop = (edgeId, role) => this.spawnDropBubble(edgeId, role);
		this.sim.onNodeDrop = (nodeId) => this.spawnNodeDropBubble(nodeId);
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
			minX = Math.min(minX, node.x - NODE_WIDTH / 2);
			maxX = Math.max(maxX, node.x + NODE_WIDTH / 2);
			minY = Math.min(minY, node.y - NODE_HEIGHT / 2);
			maxY = Math.max(maxY, node.y + NODE_HEIGHT / 2);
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
		this.edgePaths.clear();
		this.edgeForwardPaths.clear();
		this.edgeReversePaths.clear();

		for (const edge of this.sim.edges) {
			const fpInfo = this.portPositions.get(`${edge.id}-from`);
			const tpInfo = this.portPositions.get(`${edge.id}-to`);
			if (!fpInfo || !tpInfo) continue;

			const basePath = computeSimplePath(fpInfo, fpInfo.side, tpInfo, tpInfo.side);
			this.edgePaths.set(edge.id, basePath);
			this.edgeForwardPaths.set(edge.id, offsetPolyline(basePath, LINE_OFFSET));
			// Reverse path: offset the other way, then reverse point order
			this.edgeReversePaths.set(edge.id, offsetPolyline(basePath, -LINE_OFFSET).reverse());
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

			const hw = NODE_WIDTH / 2;
			const hh = NODE_HEIGHT / 2;

			// Node body
			const body = new Graphics();
			body.roundRect(-hw, -hh, NODE_WIDTH, NODE_HEIGHT, 8);
			body.fill(COLORS.nodeFill);
			body.stroke({ color: COLORS.nodeStroke, width: 1.5 });
			container.addChild(body);

			// Icon
			const icon = new Graphics();
			this.drawIcon(icon, node.type);
			container.addChild(icon);

			// Label
			const label = new Text({ text: node.label, style: labelStyle });
			label.anchor.set(0.5, 0);
			label.y = -18;
			container.addChild(label);

			// Stats text
			const statText = new Text({ text: '', style: statsStyle });
			statText.anchor.set(0.5, 0);
			statText.y = 2;
			container.addChild(statText);
			this.nodeStatTexts.set(node.id, statText);

			// Queue bar (not for internet)
			if (node.type !== 'internet') {
				const barY = 16;
				const barX = -QUEUE_BAR_WIDTH / 2;

				const qBg = new Graphics();
				qBg.roundRect(barX, barY, QUEUE_BAR_WIDTH, QUEUE_BAR_HEIGHT, 2);
				qBg.fill(COLORS.queueBg);
				container.addChild(qBg);

				const qFill = new Graphics();
				container.addChild(qFill);

				const qLabel = new Text({ text: '', style: queueLabelStyle });
				qLabel.anchor.set(0.5, 0);
				qLabel.y = barY + QUEUE_BAR_HEIGHT + 2;
				container.addChild(qLabel);

				this.nodeQueueBars.set(node.id, { bg: qBg, fill: qFill, label: qLabel });
				this.smoothedQueueRatios.set(node.id, 0);
			}

			// Per-node pointerdown: start drag
			container.on('pointerdown', (e) => {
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
		const body = container.getChildAt(0) as Graphics;
		const hw = NODE_WIDTH / 2;
		const hh = NODE_HEIGHT / 2;
		body.clear();
		body.roundRect(-hw, -hh, NODE_WIDTH, NODE_HEIGHT, 8);
		body.fill(COLORS.nodeFill);
		body.stroke({
			color: selected ? COLORS.textPrimary : COLORS.nodeStroke,
			width: selected ? 2 : 1.5,
		});
	}

	private drawIcon(g: Graphics, type: string): void {
		g.y = -40;
		const c = COLORS.textSecondary;
		const sw = 1.5;

		switch (type) {
			case 'internet': {
				const r = 10;
				g.circle(0, 0, r);
				g.stroke({ color: c, width: sw });
				g.moveTo(-r, 0); g.lineTo(r, 0);
				g.stroke({ color: c, width: sw });
				g.ellipse(0, 0, r * 0.4, r);
				g.stroke({ color: c, width: sw });
				g.ellipse(0, -r * 0.45, r * 0.82, r * 0.15);
				g.stroke({ color: c, width: sw });
				g.ellipse(0, r * 0.45, r * 0.82, r * 0.15);
				g.stroke({ color: c, width: sw });
				break;
			}
			case 'gateway':
				g.moveTo(0, -10); g.lineTo(9, -5); g.lineTo(9, 3);
				g.quadraticCurveTo(0, 12, 0, 12);
				g.quadraticCurveTo(0, 12, -9, 3);
				g.lineTo(-9, -5); g.closePath();
				g.stroke({ color: c, width: sw });
				break;
			case 'server':
				g.roundRect(-10, -10, 20, 6, 1); g.stroke({ color: c, width: sw });
				g.roundRect(-10, -2, 20, 6, 1); g.stroke({ color: c, width: sw });
				g.roundRect(-10, 6, 20, 6, 1); g.stroke({ color: c, width: sw });
				g.circle(6, -7, 1); g.fill(c);
				g.circle(6, 1, 1); g.fill(c);
				g.circle(6, 9, 1); g.fill(c);
				break;
			case 'database':
				g.ellipse(0, -7, 10, 4); g.stroke({ color: c, width: sw });
				g.moveTo(-10, -7); g.lineTo(-10, 7); g.stroke({ color: c, width: sw });
				g.moveTo(10, -7); g.lineTo(10, 7); g.stroke({ color: c, width: sw });
				g.ellipse(0, 7, 10, 4); g.stroke({ color: c, width: sw });
				break;
			case 'firewall':
				g.moveTo(0, -10); g.lineTo(9, -5); g.lineTo(9, 3);
				g.quadraticCurveTo(0, 12, 0, 12);
				g.quadraticCurveTo(0, 12, -9, 3);
				g.lineTo(-9, -5); g.closePath();
				g.stroke({ color: c, width: sw });
				g.moveTo(-3, 1); g.lineTo(-1, 4); g.lineTo(4, -3);
				g.stroke({ color: c, width: sw });
				break;
			case 'loadbalancer':
				g.moveTo(-8, 0); g.lineTo(0, 0); g.stroke({ color: c, width: sw });
				g.moveTo(0, 0); g.lineTo(8, -7); g.stroke({ color: c, width: sw });
				g.moveTo(0, 0); g.lineTo(8, 0); g.stroke({ color: c, width: sw });
				g.moveTo(0, 0); g.lineTo(8, 7); g.stroke({ color: c, width: sw });
				g.circle(0, 0, 2); g.fill(c);
				break;
			case 'cache':
				g.moveTo(2, -10); g.lineTo(-4, 1); g.lineTo(1, 1);
				g.lineTo(-2, 10); g.lineTo(4, -1); g.lineTo(-1, -1);
				g.closePath();
				g.stroke({ color: c, width: sw });
				break;
			case 'queue':
				g.moveTo(-8, -6); g.lineTo(8, -6); g.stroke({ color: c, width: sw });
				g.moveTo(-8, -2); g.lineTo(8, -2); g.stroke({ color: c, width: sw });
				g.moveTo(-8, 2); g.lineTo(8, 2); g.stroke({ color: c, width: sw });
				g.moveTo(-8, 6); g.lineTo(8, 6); g.stroke({ color: c, width: sw });
				break;
			case 'worker':
				g.circle(0, 0, 5); g.stroke({ color: c, width: sw });
				for (let i = 0; i < 6; i++) {
					const a = (i / 6) * Math.PI * 2;
					g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
					g.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
					g.stroke({ color: c, width: sw });
				}
				break;
			case 'cdn':
				g.circle(0, 0, 8); g.stroke({ color: c, width: sw });
				g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke({ color: c, width: sw });
				g.moveTo(4, -6); g.lineTo(8, -3); g.lineTo(4, 0);
				g.stroke({ color: c, width: sw });
				break;
		}
	}

	// ─── Render ───

	private render(): void {
		this.drawEdges();
		this.updatePortPositions();
		this.drawDots();
		this.updateNodeStats();
		this.updateQueueBars();
		this.updateEdgeLabels();
		this.emitStats();
	}

	private drawEdges(): void {
		this.edgeGraphics.clear();

		for (const edge of this.sim.edges) {
			const basePath = this.edgePaths.get(edge.id);
			if (!basePath || basePath.length < 2) continue;

			// Forward (left of travel) and reverse (right of travel)
			this.drawOffsetPolyline(basePath, LINE_OFFSET);
			this.drawOffsetPolyline(basePath, -LINE_OFFSET);
		}
	}

	/**
	 * Draw a polyline offset perpendicular to each segment.
	 * Outer corners get a smooth arc; inner corners get a sharp point.
	 */
	private drawOffsetPolyline(basePath: Point[], offset: number): void {
		const firstOff = segmentOffset(basePath[0], basePath[1], offset);
		this.edgeGraphics.moveTo(basePath[0].x + firstOff.ox, basePath[0].y + firstOff.oy);

		for (let i = 1; i < basePath.length; i++) {
			const inOff = segmentOffset(basePath[i - 1], basePath[i], offset);

			if (i < basePath.length - 1) {
				const outOff = segmentOffset(basePath[i], basePath[i + 1], offset);

				// Cross product of incoming and outgoing directions determines turn sense
				const inDx = basePath[i].x - basePath[i - 1].x;
				const inDy = basePath[i].y - basePath[i - 1].y;
				const outDx = basePath[i + 1].x - basePath[i].x;
				const outDy = basePath[i + 1].y - basePath[i].y;
				const cross = inDx * outDy - inDy * outDx;

				const sharp = {
					x: basePath[i].x + inOff.ox + outOff.ox,
					y: basePath[i].y + inOff.oy + outOff.oy,
				};

				if (cross * offset > 0) {
					// Outer corner — arc from entry to exit
					const entry = { x: basePath[i].x + inOff.ox, y: basePath[i].y + inOff.oy };
					const exit = { x: basePath[i].x + outOff.ox, y: basePath[i].y + outOff.oy };
					this.edgeGraphics.lineTo(entry.x, entry.y);
					this.edgeGraphics.arcTo(sharp.x, sharp.y, exit.x, exit.y, Math.abs(offset));
				} else {
					// Inner corner — just a sharp point
					this.edgeGraphics.lineTo(sharp.x, sharp.y);
				}
			} else {
				this.edgeGraphics.lineTo(basePath[i].x + inOff.ox, basePath[i].y + inOff.oy);
			}
		}

		this.edgeGraphics.stroke({ color: COLORS.edgeLine, width: 1.5 });
	}

	private buildPorts(): void {
		for (const edge of this.sim.edges) {
			// From-adapter port
			const fromPort = this.createPortContainer(edge.fromAdapterIp);
			this.portGraphics.addChild(fromPort);
			this.portContainers.set(`${edge.id}-from`, fromPort);

			// To-adapter port
			const toPort = this.createPortContainer(edge.toAdapterIp);
			this.portGraphics.addChild(toPort);
			this.portContainers.set(`${edge.id}-to`, toPort);
		}
	}

	private createPortContainer(ip: string): Container {
		const c = new Container();
		c.eventMode = 'static';
		c.cursor = 'pointer';

		const circle = new Graphics();
		circle.circle(0, 0, PORT_RADIUS);
		circle.fill(COLORS.port);
		circle.stroke({ color: COLORS.portStroke, width: 1 });
		c.addChild(circle);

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

			let point: Point;

			if (pkt.direction === 'forward') {
				const fwdPath = this.edgeForwardPaths.get(edge.id);
				if (!fwdPath || fwdPath.length < 2) continue;
				point = interpolatePolyline(fwdPath, pkt.progress);
			} else {
				const revPath = this.edgeReversePaths.get(edge.id);
				if (!revPath || revPath.length < 2) continue;
				point = interpolatePolyline(revPath, pkt.progress);
			}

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
	 * Drop bubble at a node that refused a packet (queue full, thread cap,
	 * no routing match, etc.). Anchors top-left of the node so it doesn't
	 * collide with the top-right success/timeout bubbles.
	 */
	private spawnNodeDropBubble(nodeId: string): void {
		const wasNew = this.spawnBubble({
			key: `nodeDrop:${nodeId}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				return c ? { x: c.x - NODE_WIDTH / 2 + 8, y: c.y - NODE_HEIGHT / 2 + 8 } : null;
			},
			formatLabel: (n) => (n === 1 ? 'Drop' : `${n} Drop`),
			bgColor: BUBBLE_RED,
		});
		if (wasNew) playSfx('error');
	}

	/** Drop bubble at the adapter port that refused a packet. */
	private spawnDropBubble(edgeId: string, role: 'from' | 'to'): void {
		const portKey = `${edgeId}-${role}`;
		const wasNew = this.spawnBubble({
			key: `drop:${portKey}`,
			anchor: () => {
				const p = this.portContainers.get(portKey);
				return p ? { x: p.x, y: p.y + BUBBLE_PORT_OFFSET_Y } : null;
			},
			formatLabel: (n) => `${n} Drop`,
			bgColor: BUBBLE_RED,
		});
		if (wasNew) playSfx('error');
	}

	/**
	 * Success bubble at the top-right of the node that just received a
	 * fulfilled response (the internet node, in practice). Coalesces by
	 * status so 200s and 404s in the same burst stay separate. Plays the
	 * notification sound only when a *new* bubble appears — within a
	 * coalesce window, the sound is suppressed alongside the visual.
	 */
	private spawnRequestBubble(nodeId: string, status: number): void {
		const wasNew = this.spawnBubble({
			key: `ok:${nodeId}:${status}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				return c ? { x: c.x + NODE_WIDTH / 2 - 8, y: c.y - NODE_HEIGHT / 2 + 8 } : null;
			},
			formatLabel: (n) => (n === 1 ? `${status}` : `${n}× ${status}`),
			bgColor: statusBubbleColor(status),
		});
		if (wasNew) {
			if (status >= 200 && status < 300) playSfx('200_notif');
			else if (status >= 400 && status < 500) playSfx('404');
		}
	}

	/**
	 * Timeout bubble at the internet node — fires when a user gives up
	 * waiting for a response. Reuses the 404 sound for now (no dedicated
	 * timeout sfx yet). Coalesces so a burst becomes "5× Timeout".
	 */
	private spawnTimeoutBubble(nodeId: string): void {
		const wasNew = this.spawnBubble({
			key: `timeout:${nodeId}`,
			anchor: () => {
				const c = this.nodeContainers.get(nodeId);
				return c ? { x: c.x + NODE_WIDTH / 2 - 8, y: c.y - NODE_HEIGHT / 2 + 8 } : null;
			},
			formatLabel: (n) => (n === 1 ? 'Timeout' : `${n}× Timeout`),
			bgColor: BUBBLE_RED,
		});
		if (wasNew) playSfx('404');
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
		const lerpAlpha = 0.08;

		for (const node of this.sim.nodes) {
			const bar = this.nodeQueueBars.get(node.id);
			if (!bar) continue;
			const stats = this.sim.nodeStats.get(node.id);
			if (!stats) continue;

			const targetRatio = stats.maxQueue > 0 ? stats.queueDepth / stats.maxQueue : 0;
			const prev = this.smoothedQueueRatios.get(node.id) ?? 0;
			const smoothed = prev + (targetRatio - prev) * lerpAlpha;
			this.smoothedQueueRatios.set(node.id, smoothed);

			const fillWidth = Math.max(0, Math.min(QUEUE_BAR_WIDTH, QUEUE_BAR_WIDTH * smoothed));
			const barX = -QUEUE_BAR_WIDTH / 2;
			const barY = 16;

			let fillColor = COLORS.queueFill;
			if (smoothed > 0.8) fillColor = COLORS.queueFull;
			else if (smoothed > 0.5) fillColor = COLORS.queueWarn;

			bar.fill.clear();
			if (fillWidth > 0.5) {
				bar.fill.roundRect(barX, barY, fillWidth, QUEUE_BAR_HEIGHT, 2);
				bar.fill.fill(fillColor);
			}

			bar.label.text = `Q ${stats.queueDepth}/${stats.maxQueue}`;
		}
	}

	private updateEdgeLabels(): void {
		for (const edge of this.sim.edges) {
			const label = this.edgeLabels.get(edge.id);
			if (!label) continue;
			const eStats = this.sim.edgeStats.get(edge.id);
			if (!eStats) continue;

			const basePath = this.edgePaths.get(edge.id);
			if (!basePath || basePath.length < 2) continue;
			const mid = interpolatePolyline(basePath, 0.5);

			label.x = mid.x;
			label.y = mid.y + 18;

			const fSpd = eStats.fromAdapterSpeed >= 9999 ? '∞' : `${eStats.fromAdapterSpeed}`;
			const tSpd = eStats.toAdapterSpeed >= 9999 ? '∞' : `${eStats.toAdapterSpeed}`;
			const displayLatency = (edge.latency / DISPLAY_TIME_SCALE).toFixed(1);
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
		this.app.stage.removeChildren();
	}
}
