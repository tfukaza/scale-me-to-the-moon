import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';

/**
 * Queue-buffer process-graph node — visualizes the server-wide compute
 * queue. Owns two decorations as private children:
 *  - fill: a rising-from-bottom rectangle whose height ∝ queueRatio.
 *  - depth: a numeric label showing the current queue depth.
 *
 * Replaces the parallel `queueBufferFills` + `queueBufferTexts` Maps in
 * ProcessRenderer (deleted in Phase 4.1).
 */

const FONT = '"Space Mono", monospace';

const depthStyle = new TextStyle({
	fontFamily: FONT, fontSize: 11, fill: 0x1b2332, fontWeight: '700',
});

/** Default body dimensions (must match QUEUE_BUFFER_W/H in process-renderer.ts). */
export const QUEUE_BUFFER_WIDTH = 50;
export const QUEUE_BUFFER_HEIGHT = 38;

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
	private fill: Graphics;
	private depth: Text;
	private lastRatio = -1;
	private lastDepth = -1;

	constructor() {
		super();
		this.fill = new Graphics();
		this.container.addChild(this.fill);
		this.depth = new Text({ text: '0', style: depthStyle });
		this.depth.anchor.set(0.5, 0.5);
		this.container.addChild(this.depth);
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
}
