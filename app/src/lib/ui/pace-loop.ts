import { PaceClock, trafficAhead, type ReplayScale } from '../game/pace';
import type { TrafficView } from '../game/traffic';
import { AnimationFrames } from './animation-frames';

export interface PacedModel {
	/** False while paused: the playhead stands still. */
	active(): boolean;
	/** Simulated ms per real ms at 1×, or the complete mapping for a recording. */
	pace(): number | ReplayScale;
	speed(): number;
	traffic(): TrafficView | undefined;
	/**
	 * Whether something is in motion, for a model that has no packet record to tell from. While nothing is, the
	 * clock skips ahead; a model that keeps no record says it is always busy so it plays at its own pace.
	 */
	busy?(): boolean | undefined;
	/** Runs the model until it covers `target` simulated ms and returns how far it got. */
	advance(target: number): number;
	/** Tells the UI the model changed. Called at most every `uiIntervalMs`. */
	changed?(): void;
	/** Presentation only. Lets a paused edit settle on the existing frame loop. */
	present?(now: number): void;
}

/**
 * What a page hands the game shell so its floor plays on the shell's loop. The shell supplies the speed, and
 * plays a measurement on the same loop and clock in place of the live model while one runs.
 */
export interface LiveModel extends Omit<PacedModel, 'speed'> {
	/** The simulated ms the live model has reached. The playhead returns here when a measurement ends. */
	now(): number;
}

/** How often panels re-read the model. The floor itself redraws every frame from the traffic record. */
const uiIntervalMs = 100;

/**
 * Drives a model from animation frames: the playhead advances at the model's pace and speed, the model is
 * stepped just far enough to cover it, and the floor plays the traffic record at the playhead.
 */
export function startPaceLoop(model: PacedModel, clock = new PaceClock()) {
	const frames = new AnimationFrames();
	let raf = 0, notified = 0, dirty = false;
	function frame(timestamp: number) {
		raf = requestAnimationFrame(frame);
		const now = frames.sample(timestamp);
		if (now === undefined) return;
		if (model.active()) {
			const busy = model.busy?.() ?? trafficAhead(model.traffic(), clock.playhead);
			const target = clock.advance(frames.elapsedMs, model.pace(), model.speed(), busy);
			const reached = model.advance(target);
			clock.hold(reached);
			dirty = true;
		} else clock.previous = clock.playhead;
		model.present?.(now);
		if (dirty && model.changed && Math.round(now) - notified >= uiIntervalMs) {
			notified = Math.round(now);
			dirty = false;
			model.changed();
		}
	}
	raf = requestAnimationFrame(frame);
	return { clock, stop: () => cancelAnimationFrame(raf) };
}
