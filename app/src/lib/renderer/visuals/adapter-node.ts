/**
 * `AdapterNode` — the game's "NIC visual": a circle with a queue-fill
 * ring, a directional arrow glyph, and an IP label.
 *
 * Extends the framework's `Adapter` (spec §2.3) directly: AdapterNode
 * IS an adapter, with the visual children mounted on its container.
 * Default `direction='auto'` so a perimeter-mounted boundary AdapterNode
 * resolves its direction at link-render time — links from inside the
 * server arrive moving outward, links from outside arrive moving inward.
 */

import { Graphics, Text, TextStyle } from 'pixi.js';
import { Adapter, type AdapterDirection } from '../framework/adapter';

export type AdapterVariant = 'boundary' | 'loopback' | 'inner-shared';

export interface AdapterSnapshot {
	queueRatio: number;
}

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

export function ringColorFor(ratio: number): number {
	const r = Math.max(0, Math.min(1, ratio));
	return r >= 0.9 ? RING_RED : r >= 0.6 ? RING_ORANGE : RING_GREEN;
}

export function arrowGlyph(variant: AdapterVariant): string {
	return variant === 'loopback' ? '↕' : '↔';
}

const arrowStyle = new TextStyle({ fontFamily: FONT, fontSize: 14, fill: COLORS.textDim });
const labelStyle = new TextStyle({
	fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700',
});

export interface AdapterNodeConfig {
	variant: AdapterVariant;
	ip: string;
	/** Defaults to `'auto'` so perimeter-mounted adapters resolve direction per partner. */
	direction?: AdapterDirection;
}

export class AdapterNode extends Adapter<AdapterSnapshot> {
	readonly variant: AdapterVariant;
	private circle: Graphics;
	private ring: Graphics | null;
	private arrow: Text;
	private label: Text;
	private lastRatio = -1;

	constructor(config: AdapterNodeConfig) {
		super({
			direction: config.direction ?? 'auto',
			hitRadius: ADAPTER_RADIUS,
		});
		this.variant = config.variant;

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

		this.arrow = new Text({ text: arrowGlyph(config.variant), style: arrowStyle });
		this.arrow.anchor.set(0.5, 0.5);
		this.container.addChild(this.arrow);

		this.label = new Text({ text: config.ip, style: labelStyle });
		this.label.anchor.set(0.5, 0);
		this.label.y = ADAPTER_RADIUS + 4;
		this.container.addChild(this.label);
	}

	override update(snap: AdapterSnapshot): void {
		if (this.ring) this.drawRing(snap.queueRatio);
	}

	setIp(ip: string): void {
		if (this.label.text !== ip) this.label.text = ip;
	}

	private drawRing(ratio: number): void {
		if (!this.ring) return;
		const r = Math.max(0, Math.min(1, ratio));
		if (Math.abs(r - this.lastRatio) < 0.005) return;
		this.lastRatio = r;
		this.ring.clear();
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
