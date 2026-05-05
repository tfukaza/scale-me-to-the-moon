import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';

/**
 * Variant selects optional decorations + arrow direction.
 *
 * - `boundary` — external NIC at the container's left edge. Has the
 *   queue-fill ring (driven by ServerNode's compute queue ratio).
 * - `loopback` — internal `127.0.0.1` adapter inside the container.
 *   No ring (no separate queue). Vertical arrow ↕.
 * - `inner-shared` — process-graph's shared inbound adapter
 *   (`__shared__adapter-in`) inside the pipeline area. No ring.
 *
 * All variants share the same circle radius / stroke / font sizes so
 * the network reads as one type of object regardless of placement.
 */
export type AdapterVariant = 'boundary' | 'loopback' | 'inner-shared';

export interface AdapterSnapshot {
	/** 0..1 — only used for the boundary variant. */
	queueRatio: number;
}

/** Visual constants shared across every adapter (see Fix 3 + visual rules). */
export const ADAPTER_RADIUS = 26;
export const ADAPTER_STROKE_WIDTH = 2;
export const ADAPTER_RING_RADIUS = 32;
const FONT = '"Space Mono", monospace';
const COLORS = {
	bg: 0xffffff,
	stroke: 0x1b2332,
	textPrimary: 0x1b2332,
	textDim: 0x8b949e,
	ringBackdrop: 0x1b2332,
};
export const RING_GREEN = 0x16a34a;
export const RING_ORANGE = 0xf97316;
export const RING_RED = 0xef4444;

/** Threshold-based ring color. Exported for unit testing. */
export function ringColorFor(ratio: number): number {
	const r = Math.max(0, Math.min(1, ratio));
	return r >= 0.9 ? RING_RED : r >= 0.6 ? RING_ORANGE : RING_GREEN;
}

/** Variant → arrow glyph (bidirectional vs vertical). Exported for testing. */
export function arrowGlyph(variant: AdapterVariant): string {
	return variant === 'loopback' ? '↕' : '↔';
}

const arrowStyle = new TextStyle({ fontFamily: FONT, fontSize: 14, fill: COLORS.textDim });
const labelStyle = new TextStyle({
	fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700',
});

export interface AdapterNodeConfig {
	variant: AdapterVariant;
	/** Initial IP — overridden by snapshot updates. */
	ip: string;
}

/**
 * First-class adapter visual. Replaces three inline constructions
 * (boundary at renderer.ts:810, loopback at renderer.ts:761, inner shared
 * at process-renderer.ts:628) and the parallel `boundaryAdapterRings` /
 * `adapterQueueRings` Maps.
 */
export class AdapterNode extends NodeVisual<AdapterSnapshot> {
	readonly variant: AdapterVariant;
	private circle: Graphics;
	private ring: Graphics | null;
	private arrow: Text;
	private label: Text;
	private lastRatio = -1;

	constructor(config: AdapterNodeConfig) {
		super();
		this.variant = config.variant;

		// Ring sits behind everything for the boundary variant. Optional.
		if (config.variant === 'boundary') {
			this.ring = new Graphics();
			this.container.addChild(this.ring);
		} else {
			this.ring = null;
		}

		this.circle = new Graphics();
		this.circle.circle(0, 0, ADAPTER_RADIUS);
		this.circle.fill(COLORS.bg);
		this.circle.stroke({ color: COLORS.stroke, width: ADAPTER_STROKE_WIDTH });
		this.container.addChild(this.circle);

		this.arrow = new Text({
			text: arrowGlyph(config.variant),
			style: arrowStyle,
		});
		this.arrow.anchor.set(0.5, 0.5);
		this.container.addChild(this.arrow);

		this.label = new Text({ text: config.ip, style: labelStyle });
		this.label.anchor.set(0.5, 0);
		this.label.y = ADAPTER_RADIUS + 4; // 30 = 26 + 4
		this.container.addChild(this.label);
	}

	update(snap: AdapterSnapshot): void {
		if (this.ring) this.drawRing(snap.queueRatio);
	}

	/** Update the IP label. Use only if the wire's IP can change at runtime. */
	setIp(ip: string): void {
		if (this.label.text !== ip) this.label.text = ip;
	}

	private drawRing(ratio: number): void {
		if (!this.ring) return;
		const r = Math.max(0, Math.min(1, ratio));
		// Cheap optimization — small ratio jitter doesn't need a full redraw.
		if (Math.abs(r - this.lastRatio) < 0.005) return;
		this.lastRatio = r;
		this.ring.clear();
		// Faint backdrop so the ring is visible at zero load.
		this.ring.circle(0, 0, ADAPTER_RING_RADIUS);
		this.ring.stroke({ color: COLORS.ringBackdrop, width: 2, alpha: 0.4 });
		if (r > 0.001) {
			const start = -Math.PI / 2;
			const end = start + r * Math.PI * 2;
			this.ring.arc(0, 0, ADAPTER_RING_RADIUS, start, end);
			this.ring.stroke({ color: ringColorFor(r), width: 4, alpha: 0.95 });
		}
	}
}
