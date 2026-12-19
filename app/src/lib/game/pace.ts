import type { TrafficView } from './traffic';

/**
 * How fast simulated time plays on screen. Backend work is the opposite of a usual factory game: cables are
 * near-instant and the time is spent inside machines, so a web request lives only tens of simulated ms.
 */
export interface Timing {
	/** Simulated ms per step. */
	readonly interval: number;
	/** Simulated ms played per real ms at 1×. */
	readonly pace: number;
	readonly speeds: readonly number[];
}

/**
 * Web models step in 50 ms slices and play slowly enough to follow one request from machine to machine. At 1×
 * a request takes about a quarter of a second to cross a cable (4 ms), an app's 11 ms of work takes 0.7 s and a
 * 33 ms database query takes 2 s. 64× is real time; 256× is one simulated second every 250 ms.
 */
export const webTiming: Timing = { interval: 50, pace: 1 / 64, speeds: [1, 4, 16, 64, 256] };

/** A two-millisecond roof transfer spans about eight displayed frames at 30 fps. */
export const roofCloseUpPace = 1 / 128;

/** Jobs run for whole seconds on workers, so job models play one simulated ms per real ms. */
export const jobTiming: Timing = { interval: 250, pace: 1, speeds: [1, 2, 4] };

/**
 * The Sandbox plays at the web pace, so a request can be followed, on a longer ladder: its waves last a minute,
 * so 64× is real time and 1024× plays sixteen simulated seconds a second.
 */
export const sandboxTiming: Timing = { interval: 50, pace: 1 / 64, speeds: [1, 8, 64, 256, 1024] };
/** The Sandbox opens at real time. */
export const sandboxSpeed = 64;

/** While nothing is on the floor the clock skips ahead at the old whole-second pace. */
export const idlePace = 4;
/** A long frame (a background tab, a slow device) advances at most this much real time. */
const longestFrameMs = 100;

/** True when some packet is on the floor at `at` or later in the recorded future. */
export function trafficAhead(view: TrafficView | undefined, at: number) {
	if (!view) return false;
	for (let i = view.legs.length - 1; i >= 0; i--) if (view.legs[i].t1 >= at) return true;
	for (let i = view.stays.length - 1; i >= 0; i--) if (view.stays[i].end >= at) return true;
	if (view.mounted) for (const mounted of view.mounted) if (trafficAhead(mounted, at)) return true;
	return false;
}

/** A recorded run may give different parts of its timeline different
 * amounts of screen time. This conversion has no mutable time of its own. */
export interface ReplayScale {
	screenAt(simulatedMs: number): number;
	simulatedAt(screenMs: number): number;
}

/**
 * The playhead the floor draws at, in simulated ms. The host advances the model until it covers the playhead;
 * the floor plays the model's traffic record at the playhead. Pure and frame-driven, so it is easy to test.
 */
export class PaceClock {
	/** The simulated time the floor shows. */
	playhead = 0;
	/** The playhead at the previous frame: legs crossed since then are drawn as streaks. */
	previous = 0;

	reset(at = 0) {
		this.playhead = this.previous = at;
	}

	/** Moves the playhead for one frame and returns the simulated time the model must reach. */
	advance(realMs: number, pace: number | ReplayScale, speed: number, busy: boolean) {
		this.previous = this.playhead;
		const elapsed = Math.min(Math.max(0, realMs), longestFrameMs);
		if (typeof pace === 'number') {
			const rate = busy ? pace * speed : Math.max(pace * speed, idlePace);
			this.playhead += elapsed * rate;
		} else if (elapsed && speed) {
			// Integrate across every pace boundary crossed by this frame.
			this.playhead = pace.simulatedAt(pace.screenAt(this.playhead) + elapsed * speed);
		}
		return this.playhead;
	}

	/** The model could only reach `horizon`, e.g. at the end of a run: the playhead waits there. */
	hold(horizon: number) {
		if (this.playhead > horizon) this.playhead = horizon;
		if (this.previous > this.playhead) this.previous = this.playhead;
	}
}
