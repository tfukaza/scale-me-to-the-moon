import { fps } from './animation-rate.json';

export const animationFps = fps;
export const animationFrameMs = 1000 / fps;

/** Whole frames since an action began. Tolerate roundoff from accumulated
 * ⅓ ms fractions so a pose doesn't repeat just before a frame boundary. */
export function elapsedFrames(ms: number) {
	return Math.floor((ms * animationFps) / 1000 + 1e-7);
}

/**
 * Sample the browser's shared frame timestamp on the same grid in every
 * renderer. Rounding each delay to a whole number of refreshes would turn
 * 30 fps into 24 on a 120 Hz display with a slightly early fourth refresh.
 * Allow half a millisecond for timestamps reported at integer precision.
 */
export class AnimationFrames {
	private previous = -1;
	elapsedMs = 0;

	/** One sample per slot. A dropped refresh skips poses, never elapsed time. */
	sample(timestamp: number): number | undefined {
		const frame = elapsedFrames(timestamp + 0.5);
		if (frame <= this.previous) return;
		this.elapsedMs = this.previous < 0 ? 0 : ((frame - this.previous) * 1000) / animationFps;
		this.previous = frame;
		return (frame * 1000) / animationFps;
	}
}
