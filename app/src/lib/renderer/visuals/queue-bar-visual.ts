import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';

/**
 * Generic-node queue indicator — used by GameRenderer's `buildSimpleNode`
 * for nodes like database, gateway, queue, worker. Owns the bg track,
 * filled fraction, and the "Q n/N" label as private children.
 *
 * Replaces the parallel `nodeQueueBars` Map in renderer.ts (Phase 4.2).
 *
 * NOTE: this lives in renderer.ts's coord system, NOT process-renderer's,
 * so it uses the GameRenderer color palette + dimensions.
 */

const FONT_HEADING = '"Space Mono", monospace';

const QUEUE_BG = 0xe8ecf0;
const QUEUE_FILL = 0x1b2332;
const QUEUE_WARN = 0xe16f24;
const QUEUE_FULL = 0xe5534b;
const TEXT_DIM = 0x8b949e;

export const QUEUE_BAR_WIDTH = 120;
export const QUEUE_BAR_HEIGHT = 6;
const BAR_Y = 16;

const labelStyle = new TextStyle({
	fontFamily: FONT_HEADING, fontSize: 10, fill: TEXT_DIM,
});

export interface QueueBarSnapshot {
	depth: number;
	maxQueue: number;
}

/** Color stop for the bar fill — black (low) → orange (warn) → red (full). */
export function queueBarColorFor(ratio: number): number {
	if (ratio > 0.8) return QUEUE_FULL;
	if (ratio > 0.5) return QUEUE_WARN;
	return QUEUE_FILL;
}

export class QueueBarVisual extends NodeVisual<QueueBarSnapshot> {
	private bg: Graphics;
	private fill: Graphics;
	private label: Text;
	/** Smoothed (lerp'd) ratio so the bar eases toward the target each frame. */
	private smoothedRatio = 0;
	private lastDepth = -1;
	private lastMax = -1;

	constructor() {
		super();
		const barX = -QUEUE_BAR_WIDTH / 2;
		this.bg = new Graphics();
		this.bg.roundRect(barX, BAR_Y, QUEUE_BAR_WIDTH, QUEUE_BAR_HEIGHT, 2);
		this.bg.fill(QUEUE_BG);
		this.container.addChild(this.bg);

		this.fill = new Graphics();
		this.container.addChild(this.fill);

		this.label = new Text({ text: '', style: labelStyle });
		this.label.anchor.set(0.5, 0);
		this.label.y = BAR_Y + QUEUE_BAR_HEIGHT + 2;
		this.container.addChild(this.label);
	}

	update(snap: QueueBarSnapshot): void {
		const targetRatio = snap.maxQueue > 0 ? snap.depth / snap.maxQueue : 0;
		// Lerp toward target so bar transitions feel smooth.
		const lerpAlpha = 0.08;
		this.smoothedRatio = this.smoothedRatio + (targetRatio - this.smoothedRatio) * lerpAlpha;

		const fillWidth = Math.max(0, Math.min(QUEUE_BAR_WIDTH, QUEUE_BAR_WIDTH * this.smoothedRatio));
		const barX = -QUEUE_BAR_WIDTH / 2;

		this.fill.clear();
		if (fillWidth > 0.5) {
			this.fill.roundRect(barX, BAR_Y, fillWidth, QUEUE_BAR_HEIGHT, 2);
			this.fill.fill(queueBarColorFor(this.smoothedRatio));
		}

		// Only rewrite text on integer change (Pixi Text re-rasterizes).
		if (snap.depth !== this.lastDepth || snap.maxQueue !== this.lastMax) {
			this.lastDepth = snap.depth;
			this.lastMax = snap.maxQueue;
			this.label.text = `Q ${snap.depth}/${snap.maxQueue}`;
		}
	}
}
