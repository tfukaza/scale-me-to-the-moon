import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';
import { NodePort } from './node-port';
import type { PerimeterSide } from '../framework/perimeter';
import { CORNER_RADIUS } from './visual-rules';

/**
 * Queue-buffer process-graph node — the server-wide compute queue.
 *
 * Owns its body, label, fill bar, depth counter, AND the small left
 * and right snap-port circles where Links attach (so a Link from the
 * boundary adapter can land on the queue's left port instead of its
 * centre). Replaces the previous mixed model where ProcessRenderer
 * drew the body+label inline and only the fill+depth lived inside the
 * NodeVisual.
 */

const FONT = '"Space Mono", monospace';

const labelStyle = new TextStyle({
	fontFamily: FONT, fontSize: 9, fill: 0x8b949e, fontWeight: '700',
});

const depthStyle = new TextStyle({
	fontFamily: FONT, fontSize: 11, fill: 0x1b2332, fontWeight: '700',
});

/** Default body dimensions (must match QUEUE_BUFFER_W/H in process-renderer.ts). */
export const QUEUE_BUFFER_WIDTH = 50;
export const QUEUE_BUFFER_HEIGHT = 38;

const BORDER_COLOR = 0xc0c8d0;
const BG_COLOR = 0xffffff;

export interface QueueBufferSnapshot {
	/** 0..1 — fill height as a fraction of body height. */
	ratio: number;
	/** Depth value to display. */
	depth: number;
}

/** Threshold-based queue-fill color (matches the boundary adapter ring). */
export function queueColorFor(ratio: number): number {
	const r = Math.max(0, Math.min(1, ratio));
	return r >= 0.9 ? 0xef4444 : r >= 0.6 ? 0xf97316 : 0x16a34a;
}

export class QueueBufferNodeVisual extends NodeVisual<QueueBufferSnapshot> {
	private body: Graphics;
	private label: Text;
	private fill: Graphics;
	private depth: Text;
	readonly leftPort: NodePort;
	readonly rightPort: NodePort;
	readonly bottomPort: NodePort;
	private lastRatio = -1;
	private lastDepth = -1;

	constructor() {
		super();

		const w = QUEUE_BUFFER_WIDTH;
		const h = QUEUE_BUFFER_HEIGHT;
		const hw = w / 2;
		const hh = h / 2;

		// Body — drawn first so the fill rectangle and depth text overlay
		// correctly.
		this.body = new Graphics();
		this.body.roundRect(-hw, -hh, w, h, CORNER_RADIUS);
		this.body.fill(BG_COLOR);
		this.body.stroke({ color: BORDER_COLOR, width: 1.5 });
		this.container.addChild(this.body);

		// Title label above the body so it stays readable as the fill
		// rises from the bottom.
		this.label = new Text({ text: 'Queue', style: labelStyle });
		this.label.anchor.set(0.5, 0.5);
		this.label.y = -hh - 8;
		this.container.addChild(this.label);

		// Fill bar (rises from the bottom inside the body).
		this.fill = new Graphics();
		this.container.addChild(this.fill);

		// Depth counter, centred.
		this.depth = new Text({ text: '0', style: depthStyle });
		this.depth.anchor.set(0.5, 0.5);
		this.container.addChild(this.depth);

		// Snap ports — small circles on the left, right, and bottom edges.
		// Left = inbound from the boundary adapter. Right = outbound to the
		// trigger column. Bottom = response leg landing from the relay row
		// below (the response loop closes here).
		this.leftPort = new NodePort({ x: -hw, y: 0, side: 'left', borderColor: BORDER_COLOR });
		this.rightPort = new NodePort({ x: hw, y: 0, side: 'right', borderColor: BORDER_COLOR });
		this.bottomPort = new NodePort({ x: 0, y: hh, side: 'bottom', borderColor: BORDER_COLOR });
		// Framework `addChild` so Canvas adoption registers each NodePort
		// (otherwise their worldPos() returns null without a canvas link).
		this.addChild(this.leftPort);
		this.addChild(this.rightPort);
		this.addChild(this.bottomPort);
	}

	update(snap: QueueBufferSnapshot): void {
		// Fill bar — only redraw on ratio change beyond a small jitter threshold.
		const r = Math.max(0, Math.min(1, snap.ratio));
		if (Math.abs(r - this.lastRatio) > 0.005) {
			this.lastRatio = r;
			const w = QUEUE_BUFFER_WIDTH;
			const h = QUEUE_BUFFER_HEIGHT;
			const hw = w / 2;
			const hh = h / 2;
			const fillH = (h - 4) * r;
			this.fill.clear();
			if (fillH > 0.5) {
				this.fill.roundRect(-hw + 2, hh - 2 - fillH, w - 4, fillH, 3);
				this.fill.fill({ color: queueColorFor(r), alpha: 0.7 });
			}
		}
		// Depth text — only rewrite when the integer changes.
		if (snap.depth !== this.lastDepth) {
			this.lastDepth = snap.depth;
			this.depth.text = `${snap.depth}`;
		}
	}

	override portLocalPos(name: string): { x: number; y: number; side: PerimeterSide } | null {
		if (name === 'left') return { x: this.leftPort.localX, y: this.leftPort.localY, side: 'left' };
		if (name === 'right') return { x: this.rightPort.localX, y: this.rightPort.localY, side: 'right' };
		if (name === 'bottom') return { x: this.bottomPort.localX, y: this.bottomPort.localY, side: 'bottom' };
		return null;
	}

	/** The framework `Adapter` (NodePort) registered under `name`, or null. */
	port(name: string): NodePort | null {
		if (name === 'left') return this.leftPort;
		if (name === 'right') return this.rightPort;
		if (name === 'bottom') return this.bottomPort;
		return null;
	}
}
