import { PaceClock } from '../game/pace';
import { AnimationFrames } from './animation-frames';

interface PacedModel {
	/** False while paused: the playhead stands still, and so does everything drawn from it. */
	active(): boolean;
	speed(): number;
	/** Runs the model until it covers `target` simulated ms and returns how far it got. */
	advance(target: number): number;
	/** Tells the UI the model changed. Called at most every `uiIntervalMs`. */
	changed?(): void;
	/** Draws the frame at the clock's playhead. `realMs` is only for what belongs to the screen, such as a sound's spacing. */
	present?(realMs: number): void;
}

/** How often panels re-read the model. The floor itself redraws every frame from the traffic record. */
const uiIntervalMs = 100;

/**
 * Drives a model from animation frames, sampled on the shared 30 fps grid: the playhead advances at the clock's pace
 * times the model's speed, the model is stepped just far enough to cover it, and the floor is drawn at the playhead.
 */
export function startPaceLoop(model: PacedModel, clock = new PaceClock()) {
	const frames = new AnimationFrames();
	let raf = 0, notified = 0, dirty = false;
	function frame(timestamp: number) {
		raf = requestAnimationFrame(frame);
		const now = frames.sample(timestamp);
		if (now === undefined) return;
		if (model.active()) {
			const target = clock.advance(frames.elapsedMs, model.speed());
			clock.hold(model.advance(target));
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
