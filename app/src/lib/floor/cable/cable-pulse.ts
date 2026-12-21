import type { Point } from '../../game/polyline';

export interface LightSample extends Point {
	/** A covered section still occupies its place along the physical run. */
	hidden?: boolean;
	thin?: boolean;
	/** A recessed Fabric window or an individual core in a shared sleeve. */
	core?: 'trunk' | 'split';
	/** Optical surfaces can be separated by an opaque machine housing. */
	raised?: boolean;
}

export const pulseReach = 24;

/**
 * Native pixel samples along the installed glass, roughly one per pixel.
 * The caller chooses the front sample from the measured flight, including
 * any cut. A tail only lights samples the signal has already crossed.
 */
export function cablePulse(
	c: CanvasRenderingContext2D,
	lane: readonly LightSample[],
	front: number,
	reverse: boolean,
	color: string,
	size: 'duplex' | 'single' | 'follow' | 'orbital',
	alpha = 1,
	trailFraction = 0,
	replyTail?: string,
) {
	if (front < 0 || front >= lane.length || alpha <= 0) return;
	const raised = size === 'orbital';
	const narrow = size === 'duplex';
	const reach = narrow ? 16 : pulseReach;
	const head = reverse ? lane.length - 1 - front : front;
	const sign = reverse ? 1 : -1;
	const original = c.globalAlpha;
	alpha *= original;

	// A compressed hop can finish between frames. Keep its last trace on
	// the receiving strand, without advancing the tip or relighting a cut.
	const trail = Math.round(front * Math.min(1, trailFraction));
	c.fillStyle = replyTail ?? color;
	for (let i = trail; i > reach; i -= 2) {
		const p = lane[head + sign * i];
		if (p.hidden || !!p.raised !== raised) continue;
		c.globalAlpha = alpha * (narrow ? 0.04 + 0.15 * (1 - i / trail) : 0.07 + 0.32 * (1 - i / trail));
		if (narrow) c.fillRect(p.x, p.y, 2, 2);
		else c.fillRect(p.x - 1, p.y - 1, 3, 3);
	}

	// Keep the two 2 px beams of a duplex lead distinct in a crowd.
	// The wider, tapered beam has a coloured wake and a white-hot tip.
	for (let i = Math.min(front, reach); i >= 0; i--) {
		const p = lane[head + sign * i];
		if (p.hidden || !!p.raised !== raised) continue;
		c.fillStyle = replyTail && i >= (narrow ? 6 : 10) ? replyTail : color;
		const power = 1 - i / (reach + 1);
		if (narrow) {
			c.globalAlpha = alpha * power;
			c.fillRect(p.x, p.y, 2, 2);
			continue;
		}
		if (p.core) {
			c.globalAlpha = alpha * power;
			// Keep the coloured wake inside the glass. Two simultaneous
			// signals each use a narrow core where their routes overlap.
			if (p.core === 'split' || i > 16) c.fillRect(p.x, p.y, 1, 1);
			else c.fillRect(p.x, p.y - 1, 1, 3);
			continue;
		}
		// Adjacent samples overlap. Give the jacket just a little reflected
		// light at the tip, keeping the dark edging visible around the tail.
		if (!p.thin && i < 14) {
			c.globalAlpha = alpha * (size === 'follow' ? 0.16 : 0.1) * power * power;
			c.fillRect(p.x - 2, p.y - 2, 5, 5);
		}
		c.globalAlpha = alpha * power * power;
		if (i > 15) c.fillRect(p.x, p.y, 1, 1);
		else c.fillRect(p.x - 1, p.y - 1, 3, 3);
	}
	if (!narrow) {
		// Lay down the core last so the next sample cannot erase it.
		c.fillStyle = '#fffce6';
		const hot = size === 'follow' ? 7 : 4;
		for (let i = Math.min(front, hot); i >= 0; i--) {
			const p = lane[head + sign * i];
			if (p.hidden || !!p.raised !== raised) continue;
			c.globalAlpha = alpha * (1 - i / (hot + 2));
			c.fillRect(p.x, p.y, 1, 1);
		}
	}
	c.globalAlpha = original;
}
