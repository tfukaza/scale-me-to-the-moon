/**
 * How fast simulated time plays on screen. Backend work is the opposite of a usual factory game: cables are
 * near-instant and the time is spent inside machines, so a web request lives only tens of simulated ms.
 *
 * The live campaign's 1×: one simulated millisecond plays in a tenth of a real second, so a 4 ms hop takes 0.4 s
 * and a packet can be followed from machine to machine. A simulated second is 100 real seconds at 1× and about
 * six at 16×. The service never skips ahead: what plays is what runs.
 */
export const livePace = 1 / 100;
export const liveSpeeds: readonly number[] = [1, 2, 4, 8, 16];
/** A long frame (a background tab, a slow device) advances at most this much real time. */
const longestFrameMs = 100;

/**
 * Stage time: how long simulated moment `simMs` is into the show at 1×, in ms. Every picture of the world is drawn
 * from it or from the playhead itself, so a pause holds all of them and a higher speed plays all of them faster.
 */
export function stageOf(simMs: number, pace = livePace) {
	return simMs / pace;
}

/**
 * The one clock the floor draws at. The host advances the model until it covers the playhead; the floor plays the
 * model's traffic record at the playhead. Pure and frame-driven, so it is easy to test.
 */
export class PaceClock {
	/** The simulated time the floor shows, in ms. */
	playhead = 0;
	/** The playhead at the previous frame: what happened since then is new on this one. */
	previous = 0;

	/** `pace` is the simulated ms played per real ms at 1×. */
	constructor(readonly pace = livePace) {}

	/** Stage time at the playhead: screen ms at 1×. It stands still while the playhead does. */
	get stageMs() { return stageOf(this.playhead, this.pace); }

	reset(at = 0) {
		this.playhead = this.previous = at;
	}

	/** Moves the playhead for one frame of `realMs` at `speed` and returns the simulated time the model must reach. */
	advance(realMs: number, speed: number) {
		this.previous = this.playhead;
		this.playhead += Math.min(Math.max(0, realMs), longestFrameMs) * this.pace * speed;
		return this.playhead;
	}

	/** The model could only reach `horizon`, e.g. at the end of a run: the playhead waits there. */
	hold(horizon: number) {
		if (this.playhead > horizon) this.playhead = horizon;
		if (this.previous > this.playhead) this.previous = this.playhead;
	}
}
