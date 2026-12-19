import type { ReplayScale } from '../../game/pace';

/** A reversible presentation clock made of contiguous linear segments.
 * Only the sampling rate changes. All stops remain in simulation time. */
export class ReplaySegments implements ReplayScale {
	private readonly times = [0];
	private readonly screens = [0];

	protected segment(end: number, budget: number, rate: number) {
		const delta = end - this.times[this.times.length - 1];
		if (delta <= 0) return;
		this.screens.push(this.screens[this.screens.length - 1] + Math.min(delta * rate, budget));
		this.times.push(end);
	}

	private convert(value: number, from: number[], to: number[]) {
		let lo = 0, hi = from.length;
		while (lo + 1 < hi) {
			const mid = (lo + hi) >>> 1;
			if (from[mid] <= value) lo = mid;
			else hi = mid;
		}
		const delta = value - from[lo];
		return to[lo] + (hi === from.length ? delta : delta * (to[hi] - to[lo]) / (from[hi] - from[lo]));
	}

	screenAt(t: number) { return this.convert(t, this.times, this.screens); }
	simulatedAt(s: number) { return this.convert(s, this.screens, this.times); }
}
