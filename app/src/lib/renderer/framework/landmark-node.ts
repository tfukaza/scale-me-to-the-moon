import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';
import { CORNER_RADIUS } from './visual-rules';

/**
 * "Landmark" process-graph node — trigger / embedded-db / ok. Owns
 * two decorations as private children:
 *  - glow: an outer rounded-rect stroke that pulses (alpha decay over
 *    PULSE_MS) when the node fires.
 *  - count: a "× N" text in the header showing concurrent in-flight
 *    requests for the rule.
 *
 * Replaces the parallel `nodeGlowOverlay` + `nodeCountText` Maps in
 * ProcessRenderer (deleted in Phase 4.1).
 */

const FONT = '"Space Mono", monospace';

const countStyleActive = new TextStyle({
	fontFamily: FONT, fontSize: 10, fill: 0x1b2332, fontWeight: '700',
});
const countStyleIdle = new TextStyle({
	fontFamily: FONT, fontSize: 10, fill: 0x8b949e, fontWeight: '700',
});

/** Glow stroke wraps the body 2px outside it, with the same corner curve. */
const GLOW_CORNER_RADIUS = CORNER_RADIUS + 2;

export interface LandmarkSnapshot {
	/** 0..1 alpha — drives glow visibility and decay. */
	pulseAlpha: number;
	/** Active concurrency for the rule this landmark represents. */
	count: number;
	/** Glow stroke color (depends on landmark type). */
	glowColor: number;
	/** Body width — used to size the glow stroke. */
	bodyW: number;
	/** Body height. */
	bodyH: number;
	/** Header height (for positioning the count badge). */
	headerH: number;
}

/**
 * Convert a remaining-pulse-time (ms) into a 0..1 alpha. Used by the
 * registry walk to compute LandmarkSnapshot.pulseAlpha.
 */
export function pulseAlphaFor(remainingMs: number, totalMs: number): number {
	if (remainingMs <= 0 || totalMs <= 0) return 0;
	const a = remainingMs / totalMs;
	return a < 0 ? 0 : a > 1 ? 1 : a;
}

export class LandmarkNodeVisual extends NodeVisual<LandmarkSnapshot> {
	private glow: Graphics;
	private count: Text;
	private lastAlpha = -1;
	private lastCount = -1;
	private lastGlowColor = -1;
	private lastBodyW = -1;
	private lastBodyH = -1;

	constructor(initial: { headerH: number; halfW: number }) {
		super();
		this.glow = new Graphics();
		this.glow.alpha = 0;
		this.container.addChild(this.glow);

		this.count = new Text({ text: '× 0', style: countStyleIdle });
		this.count.anchor.set(1, 0.5);
		this.count.x = initial.halfW - 6;
		this.count.y = -((initial.halfW * 0) /* placeholder */) - 0;
		// caller sets count.x/y by knowing the body geometry; we set y in update.
		this.container.addChild(this.count);
	}

	update(snap: LandmarkSnapshot): void {
		// Glow — only redraw when something changed (alpha jitter, body size, color).
		const alphaChanged = Math.abs(snap.pulseAlpha - this.lastAlpha) > 0.005;
		const sizeChanged = snap.bodyW !== this.lastBodyW || snap.bodyH !== this.lastBodyH;
		const colorChanged = snap.glowColor !== this.lastGlowColor;
		if (alphaChanged || sizeChanged || colorChanged) {
			this.lastAlpha = snap.pulseAlpha;
			this.lastBodyW = snap.bodyW;
			this.lastBodyH = snap.bodyH;
			this.lastGlowColor = snap.glowColor;
			const hw = snap.bodyW / 2;
			const hh = snap.bodyH / 2;
			this.glow.clear();
			if (snap.pulseAlpha > 0) {
				this.glow.roundRect(-hw - 2, -hh - 2, snap.bodyW + 4, snap.bodyH + 4, GLOW_CORNER_RADIUS);
				this.glow.stroke({ color: snap.glowColor, width: 3, alpha: snap.pulseAlpha });
			}
			this.glow.alpha = snap.pulseAlpha;
		}

		// Count badge — only rewrite text when value or active state flips.
		if (snap.count !== this.lastCount) {
			this.lastCount = snap.count;
			this.count.text = `× ${snap.count}`;
			this.count.style = snap.count > 0 ? countStyleActive : countStyleIdle;
		}
		// Always re-anchor count Y in case headerH changed (rare).
		this.count.y = -snap.bodyH / 2 + snap.headerH / 2;
		this.count.x = snap.bodyW / 2 - 6;
	}
}
