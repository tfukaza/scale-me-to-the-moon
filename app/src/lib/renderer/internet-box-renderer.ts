import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import type { AgentSimulation } from '../agent-prototype/AgentSimulation';
import type { AgentBackend, ButtonClick, ButtonName, RequestSent } from '../agent-prototype/agent-types';
import { Canvas } from './framework/canvas';
import { Adapter, type CardinalDirection } from './framework/adapter';
import { Link } from './framework/link';

/**
 * Adapter for an agent dot inside the agent grid. The grid reflows
 * when population changes, so the dot's world position is computed
 * on every `worldPos()` call from the live grid math (see
 * `InternetBoxRenderer.dotPositionFor`).
 */
class AgentDotAdapter extends Adapter {
	constructor(private readonly resolve: () => { x: number; y: number } | null) {
		super({ direction: 'right' });
	}
	override worldPos(): { x: number; y: number } | null {
		return this.resolve();
	}
	override resolveDirectionFor(): CardinalDirection { return 'right'; }
}

/**
 * Adapter pinned at one of the eight frontend buttons. Position is set
 * once at layout time and never moves; the adapter overrides
 * `worldPos()` to return the cached point.
 */
class ButtonAdapter extends Adapter {
	constructor(
		private readonly side: CardinalDirection,
		private readonly point: { x: number; y: number },
	) {
		super({ direction: side });
	}
	override worldPos(): { x: number; y: number } { return this.point; }
	override resolveDirectionFor(): CardinalDirection { return this.side; }
}

/**
 * InternetBoxRenderer — PixiJS port of the agent-dashboard switchboard.
 *
 * Renders the agent grid (left) and the 8 frontend buttons (right) directly
 * into the Internet container's interior on the main canvas, with Bezier
 * lines fading from agent → button on each click. All 8 button stubs converge
 * to a single point on the right edge of the interior — that point is the
 * exit toward the wire connecting Internet to Server.
 *
 * Replaces AgentDashboard.svelte's switchboard / activity feed for the main
 * game's flattened layout. The standalone POC at /preview/agent-prototype
 * still uses the Svelte component.
 */

const COLORS = {
	bg: 0xffffff,
	border: 0xd1d9e0,
	textDim: 0x8b949e,
	textPrimary: 0x1b2332,
	rolePoster: 0x2563eb,    // blue
	roleReader: 0x16a34a,    // green
	churned: 0xef4444,       // red, dimmed via alpha
	beziearOk: 0x16a34a,
	beziearErr: 0xef4444,
	buttonBg: 0xf6f8fa,
	buttonStroke: 0xd1d9e0,
};

const FONT = '"Space Mono", monospace';

interface ActiveLine {
	key: number;
	agentId: string;
	button: ButtonName;
	ok: boolean;
	/** 'sent' = agent → button (request); 'received' = button → agent (response). */
	direction: 'sent' | 'received';
	startedAt: number;  // sim.now (sec) when event happened
	expiresAt: number;
	link: Link;
	dotAdapter: AgentDotAdapter;
}

interface ResultBubble {
	agentId: string;
	ok: boolean;
	startedAt: number;
	expiresAt: number;
	g: Graphics;
	t: Text;
}

const LINE_LIFETIME = 0.5; // seconds (sim time)
const BUBBLE_LIFETIME = 1.0; // seconds — short, doesn't pile up at high RPS

const BUTTONS: { name: ButtonName; label: string }[] = [
	{ name: 'register', label: 'register' },
	{ name: 'login', label: 'login' },
	{ name: 'claim_blogger_identity', label: 'claim blogger' },
	{ name: 'publish_post', label: 'publish post' },
	{ name: 'list_bloggers', label: 'list bloggers' },
	{ name: 'search', label: 'search' },
	{ name: 'fetch_feed', label: 'fetch feed' },
	{ name: 'fetch_post', label: 'fetch post' },
];

const buttonStyle = new TextStyle({ fontFamily: FONT, fontSize: 11, fill: COLORS.textPrimary, fontWeight: '700' });
const countStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textDim });
const headerStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textDim, letterSpacing: 1 });
const bubbleTextStyle = new TextStyle({ fontFamily: FONT, fontSize: 9, fill: 0xffffff, fontWeight: '700' });
// Emoji glyphs are colored by the OS — leave fill default and skip the
// monospace font (system-emoji renders better than forcing Space Mono).
const faceStyle = new TextStyle({ fontSize: 12 });

/**
 * Map a satisfaction value (0–100) plus lifecycle phase to a face emoji.
 * Buckets are coarse (5 ranges) so the per-frame work is "did the bucket
 * change?" — much cheaper than re-rasterizing a Text every tick. Churned
 * agents get a tombstone regardless of the underlying score.
 */
function faceForAgent(satisfaction: number, churned: boolean): string {
	if (churned) return '💀';
	if (satisfaction >= 80) return '😄';
	if (satisfaction >= 60) return '🙂';
	if (satisfaction >= 40) return '😐';
	if (satisfaction >= 20) return '😟';
	return '😡';
}

function bucketForAgent(satisfaction: number, churned: boolean): number {
	if (churned) return -1;
	if (satisfaction >= 80) return 4;
	if (satisfaction >= 60) return 3;
	if (satisfaction >= 40) return 2;
	if (satisfaction >= 20) return 1;
	return 0;
}

export class InternetBoxRenderer {
	private parent: Container;
	private ticker: Ticker;
	private agentSim: AgentSimulation;
	private frontend: AgentBackend;
	private bounds: { width: number; height: number };

	private root = new Container();
	private agentLayer = new Container();
	private linesContainer = new Container();
	private buttonLayer = new Container();
	private bubbleLayer = new Container();
	private convergenceLinks: Link[] = [];
	private buttonCountTexts: Map<ButtonName, Text> = new Map();
	/** Pre-computed center positions for each button row, in interior-local coords. */
	private buttonPositions: Map<ButtonName, { x: number; y: number }> = new Map();
	/** Permanent left-side adapter per button (entry point for transient agent → button lines). */
	private buttonLeftAdapters: Map<ButtonName, ButtonAdapter> = new Map();
	/** Single framework Canvas — adopts every Adapter under this renderer. */
	private canvas: Canvas;
	/** Convergence point Adapter (right-edge target for the static button stubs). */
	private convergenceAdapter: ButtonAdapter | null = null;

	private activeLines: ActiveLine[] = [];
	private nextLineKey = 0;
	private bubbles: ResultBubble[] = [];
	private unsubClick: (() => void) | null = null;
	private unsubSent: (() => void) | null = null;

	private tickerFn: (() => void) | null = null;

	/** Per-agent face Text (one each). Created on demand as agents spawn. */
	private agentFaces: Map<string, Text> = new Map();
	/**
	 * Last rendered satisfaction bucket per agent. We only rewrite the Text's
	 * `.text` (which forces texture re-rasterization in PixiJS) when the
	 * bucket actually crosses — most ticks are no-ops.
	 */
	private agentBuckets: Map<string, number> = new Map();

	// Layout (interior-local). Computed once at construction.
	private agentArea = { x: 8, y: 24, w: 0, h: 0 };
	private buttonArea = { x: 0, y: 24, w: 0, h: 0 };
	/** Right-edge convergence point for all button stubs → outgoing wire. */
	private convergence = { x: 0, y: 0 };

	constructor(
		parent: Container,
		ticker: Ticker,
		agentSim: AgentSimulation,
		frontend: AgentBackend,
		bounds: { width: number; height: number },
	) {
		this.parent = parent;
		this.ticker = ticker;
		this.agentSim = agentSim;
		this.frontend = frontend;
		this.bounds = bounds;

		this.computeLayout();
		this.parent.addChild(this.root);
		this.root.addChild(this.agentLayer);
		this.root.addChild(this.linesContainer);
		this.root.addChild(this.buttonLayer);
		this.root.addChild(this.bubbleLayer);
		// Single canvas for every Adapter under this renderer.
		this.canvas = new Canvas({ worldContainer: this.root });
		this.convergenceAdapter = new ButtonAdapter('left', this.convergence);
		this.canvas.adopt(this.convergenceAdapter);

		this.buildHeader();
		this.buildButtons();
		this.buildConvergenceStubs();

		this.unsubClick = this.frontend.onClick((c) => this.handleClick(c));
		this.unsubSent = this.frontend.onRequestSent((s) => this.handleSent(s));

		this.tickerFn = () => this.draw();
		this.ticker.add(this.tickerFn);
	}

	private computeLayout(): void {
		const { width, height } = this.bounds;
		// Header band (12 px) at the very top for "Agents (N)" / "Buttons" labels.
		const headerH = 14;
		const top = headerH + 4;
		const padX = 8;
		const padBottom = 8;
		const buttonW = 130;
		const gap = 16;

		this.agentArea = {
			x: padX,
			y: top,
			w: width - buttonW - gap - padX * 2,
			h: height - top - padBottom,
		};
		this.buttonArea = {
			x: width - buttonW - padX,
			y: top,
			w: buttonW,
			h: height - top - padBottom,
		};
		// All 8 button stubs converge to the right edge midpoint of the interior;
		// that point connects to the outgoing wire toward the server.
		this.convergence = { x: width - 1, y: height / 2 };
	}

	private buildHeader(): void {
		const agentsLabel = new Text({ text: 'AGENTS', style: headerStyle });
		agentsLabel.x = this.agentArea.x;
		agentsLabel.y = 4;
		this.root.addChild(agentsLabel);

		const buttonsLabel = new Text({ text: 'FRONTEND', style: headerStyle });
		buttonsLabel.x = this.buttonArea.x;
		buttonsLabel.y = 4;
		this.root.addChild(buttonsLabel);
	}

	private buildButtons(): void {
		const n = BUTTONS.length;
		const rowH = this.buttonArea.h / n;
		for (let i = 0; i < n; i++) {
			const cy = this.buttonArea.y + rowH * (i + 0.5);
			const cx = this.buttonArea.x + this.buttonArea.w / 2;
			this.buttonPositions.set(BUTTONS[i].name, { x: cx, y: cy });

			// Permanent left-side adapter — agent → button transient lines
			// land here; orientation 'left' so they arrive moving rightward.
			const leftAdapter = new ButtonAdapter('left', { x: cx, y: cy });
			this.canvas.adopt(leftAdapter);
			this.buttonLeftAdapters.set(BUTTONS[i].name, leftAdapter);

			const bg = new Graphics();
			bg.roundRect(this.buttonArea.x, cy - rowH / 2 + 2, this.buttonArea.w, rowH - 4, 4);
			bg.fill(COLORS.buttonBg);
			bg.stroke({ color: COLORS.buttonStroke, width: 1 });
			this.buttonLayer.addChild(bg);

			const label = new Text({ text: BUTTONS[i].label, style: buttonStyle });
			label.anchor.set(0, 0.5);
			label.x = this.buttonArea.x + 8;
			label.y = cy;
			this.buttonLayer.addChild(label);

			const count = new Text({ text: '—', style: countStyle });
			count.anchor.set(1, 0.5);
			count.x = this.buttonArea.x + this.buttonArea.w - 8;
			count.y = cy;
			this.buttonLayer.addChild(count);
			this.buttonCountTexts.set(BUTTONS[i].name, count);
		}
	}

	private handleSent(sent: RequestSent): void {
		// Outgoing line, agent → button. Drawn the moment the agent fires the
		// request — independent of whether the round-trip eventually succeeds.
		this.spawnLine({
			agentId: sent.agent_id,
			button: sent.button,
			ok: true,
			direction: 'sent',
			startedAt: sent.timestamp,
		});
	}

	private handleClick(click: ButtonClick): void {
		// Incoming line, button → agent. Fired when the response lands.
		this.spawnLine({
			agentId: click.agent_id,
			button: click.button,
			ok: click.ok,
			direction: 'received',
			startedAt: click.timestamp,
		});
		// Floating "200" / "ERR" bubble at the agent's dot position.
		this.spawnResultBubble(click);
	}

	private spawnLine(args: {
		agentId: string;
		button: ButtonName;
		ok: boolean;
		direction: 'sent' | 'received';
		startedAt: number;
	}): void {
		const buttonAdapter = this.buttonLeftAdapters.get(args.button);
		if (!buttonAdapter) return;
		// Sanity-check that the agent has a position right now — if the
		// grid hasn't laid out yet there's nothing to draw.
		if (!this.dotPositionFor(args.agentId)) return;

		const color = args.direction === 'sent'
			? COLORS.rolePoster
			: (args.ok ? COLORS.beziearOk : COLORS.beziearErr);
		const width = args.direction === 'sent' ? 1 : 1.5;
		const dotAdapter = new AgentDotAdapter(() => this.dotPositionFor(args.agentId));
		this.canvas.adopt(dotAdapter);
		const link = new Link({
			adapters: [dotAdapter, buttonAdapter],
			geometry: 'bezier',
			bezierSamples: 16,
			style: { color, width },
		});
		this.linesContainer.addChild(link.container);
		link.recompute();
		this.activeLines.push({
			key: ++this.nextLineKey,
			agentId: args.agentId,
			button: args.button,
			ok: args.ok,
			direction: args.direction,
			startedAt: args.startedAt,
			expiresAt: args.startedAt + LINE_LIFETIME,
			link,
			dotAdapter,
		});
		this.capLines();
	}

	private capLines(): void {
		// Cap to prevent unbounded growth at 30× saturation. ~512 keeps headroom
		// for both directions (sent + received) per agent at peak.
		while (this.activeLines.length > 512) {
			const old = this.activeLines.shift()!;
			old.link.destroy();
			old.dotAdapter.destroy();
		}
	}

	private spawnResultBubble(click: ButtonClick): void {
		const pos = this.dotPositionFor(click.agent_id);
		if (!pos) return;
		const g = new Graphics();
		const t = new Text({ text: click.ok ? '200' : 'ERR', style: bubbleTextStyle });
		t.anchor.set(0.5, 0.5);
		this.bubbleLayer.addChild(g);
		this.bubbleLayer.addChild(t);
		this.bubbles.push({
			agentId: click.agent_id,
			ok: click.ok,
			startedAt: click.timestamp,
			expiresAt: click.timestamp + BUBBLE_LIFETIME,
			g, t,
		});
		// Cap the bubble pool — at high RPS we can spawn ~hundreds/sec; older
		// ones are nearly faded anyway, drop them to keep frame cost flat.
		if (this.bubbles.length > 80) {
			const oldest = this.bubbles.shift()!;
			this.bubbleLayer.removeChild(oldest.g);
			this.bubbleLayer.removeChild(oldest.t);
			oldest.g.destroy();
			oldest.t.destroy();
		}
	}

	private drawBubbles(): void {
		const t = this.agentSim.now;
		let writeIdx = 0;
		for (let i = 0; i < this.bubbles.length; i++) {
			const b = this.bubbles[i];
			if (b.expiresAt <= t) {
				this.bubbleLayer.removeChild(b.g);
				this.bubbleLayer.removeChild(b.t);
				b.g.destroy();
				b.t.destroy();
				continue;
			}
			this.bubbles[writeIdx++] = b;
			const age = t - b.startedAt;
			const totalLife = b.expiresAt - b.startedAt;
			const lifeFrac = Math.max(0, Math.min(1, age / totalLife));
			const alpha = 1 - lifeFrac;
			const rise = lifeFrac * 18;

			const pos = this.dotPositionFor(b.agentId);
			if (!pos) continue;
			const cx = pos.x;
			const cy = pos.y - 10 - rise;
			const w = 18;
			const h = 12;
			b.g.clear();
			b.g.roundRect(cx - w / 2, cy - h / 2, w, h, 3);
			b.g.fill({ color: b.ok ? COLORS.beziearOk : COLORS.beziearErr, alpha });
			b.t.x = cx;
			b.t.y = cy;
			b.t.alpha = alpha;
		}
		this.bubbles.length = writeIdx;
	}

	/**
	 * Layout the agent face emojis in a fixed grid (cell size CELL_PX) so
	 * faces stay the same visual size as population scales 9 → 270×.
	 * Population grows by filling more cells from top-left rather than
	 * rescaling existing ones. Glyphs are only rewritten when the
	 * satisfaction bucket changes — positions and visibility update every
	 * frame, but `.text` assignment (which re-rasterizes in PixiJS) is
	 * gated by the cached bucket.
	 */
	private layoutAgentDots(): void {
		const agents = this.agentSim.agents;
		const n = agents.length;
		if (n === 0) {
			for (const f of this.agentFaces.values()) f.visible = false;
			return;
		}

		const CELL_PX = 16;
		const cols = Math.max(1, Math.floor(this.agentArea.w / CELL_PX));
		const cellW = CELL_PX;
		const cellH = CELL_PX;

		const present = new Set<string>();

		for (let i = 0; i < n; i++) {
			const a = agents[i];
			present.add(a.id);
			const col = i % cols;
			const row = Math.floor(i / cols);
			const cx = this.agentArea.x + cellW * (col + 0.5);
			const cy = this.agentArea.y + cellH * (row + 0.5);

			let f = this.agentFaces.get(a.id);
			if (!f) {
				f = new Text({ text: '', style: faceStyle });
				f.anchor.set(0.5, 0.5);
				this.agentFaces.set(a.id, f);
				this.agentLayer.addChild(f);
			}
			f.visible = true;
			f.x = cx;
			f.y = cy;

			const churned = a.phase === 'churned';
			const bucket = bucketForAgent(a.satisfaction, churned);
			if (this.agentBuckets.get(a.id) !== bucket) {
				f.text = faceForAgent(a.satisfaction, churned);
				this.agentBuckets.set(a.id, bucket);
			}
			// Keep a subtle alpha drop on churned so the tombstone reads as
			// "out of the population" without disappearing entirely.
			f.alpha = churned ? 0.5 : 1;
		}

		for (const [id, f] of this.agentFaces) {
			if (!present.has(id)) f.visible = false;
		}
	}

	private dotPositionFor(agentId: string): { x: number; y: number } | null {
		// Mirror layoutAgentDots's fixed-grid math.
		const agents = this.agentSim.agents;
		if (agents.length === 0) return null;
		const idx = agents.findIndex((a) => a.id === agentId);
		if (idx < 0) return null;
		const CELL_PX = 16;
		const cols = Math.max(1, Math.floor(this.agentArea.w / CELL_PX));
		const col = idx % cols;
		const row = Math.floor(idx / cols);
		return {
			x: this.agentArea.x + CELL_PX * (col + 0.5),
			y: this.agentArea.y + CELL_PX * (row + 0.5),
		};
	}

	private updateButtonCounts(): void {
		const counts: Record<string, { ok: number; err: number }> = {};
		for (const click of this.agentSim.getActivityFeed()) {
			const c = counts[click.button] ?? (counts[click.button] = { ok: 0, err: 0 });
			if (click.ok) c.ok++;
			else c.err++;
		}
		for (const btn of BUTTONS) {
			const t = this.buttonCountTexts.get(btn.name);
			if (!t) continue;
			const c = counts[btn.name];
			if (!c) {
				t.text = '—';
				t.style.fill = COLORS.textDim;
			} else if (c.err === 0) {
				t.text = `${c.ok}`;
				t.style.fill = COLORS.beziearOk;
			} else {
				t.text = `${c.ok}/${c.err}`;
				t.style.fill = COLORS.textPrimary;
			}
		}
	}

	private buildConvergenceStubs(): void {
		// Eight straight stubs from each button's right edge to the convergence
		// point on the right boundary. Static — built once.
		if (!this.convergenceAdapter) return;
		for (const pos of this.buttonPositions.values()) {
			const buttonRight = new ButtonAdapter('right', { x: pos.x + 60, y: pos.y });
			this.canvas.adopt(buttonRight);
			const stub = new Link({
				adapters: [buttonRight, this.convergenceAdapter],
				geometry: 'straight',
				style: { color: COLORS.border, width: 1, alpha: 0.5 },
			});
			this.linesContainer.addChild(stub.container);
			stub.recompute();
			this.convergenceLinks.push(stub);
		}
	}

	/**
	 * Per-frame: expire old lines, fade alpha across remaining ones, re-route
	 * each Bezier so it tracks any agent grid reflow (population change).
	 */
	private updateActiveLines(): void {
		const t = this.agentSim.now;
		let writeIdx = 0;
		for (let i = 0; i < this.activeLines.length; i++) {
			const line = this.activeLines[i];
			if (line.expiresAt <= t) {
				line.link.destroy();
				line.dotAdapter.destroy();
				continue;
			}
			this.activeLines[writeIdx++] = line;

			const age = t - line.startedAt;
			const totalLife = line.expiresAt - line.startedAt;
			const opacity = Math.max(0, 1 - age / totalLife);
			line.link.container.alpha = opacity;

			// Recompute every frame so the bezier tracks any agent grid
			// reflow (the AgentDotAdapter's worldPos pulls live position).
			line.link.recompute();
		}
		this.activeLines.length = writeIdx;
	}

	private draw(): void {
		this.layoutAgentDots();
		this.updateButtonCounts();
		this.updateActiveLines();
		this.drawBubbles();
	}

	destroy(): void {
		if (this.tickerFn) {
			this.ticker.remove(this.tickerFn);
			this.tickerFn = null;
		}
		this.unsubClick?.();
		this.unsubClick = null;
		this.unsubSent?.();
		this.unsubSent = null;
		// Destroying root.children cascades into Link containers, but
		// explicitly tear down Links so their bookkeeping clears too.
		for (const line of this.activeLines) {
			line.link.destroy();
			line.dotAdapter.destroy();
		}
		for (const stub of this.convergenceLinks) stub.destroy();
		if (this.root.parent) this.root.parent.removeChild(this.root);
		this.root.destroy({ children: true });
		this.agentFaces.clear();
		this.agentBuckets.clear();
		this.buttonCountTexts.clear();
		this.buttonPositions.clear();
		this.activeLines.length = 0;
		this.convergenceLinks.length = 0;
		this.bubbles.length = 0;
	}
}
