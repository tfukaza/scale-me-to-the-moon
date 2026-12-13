import { PaceClock, trafficAhead } from '../game/pace';
import type { TrafficView } from '../game/traffic';

export interface PacedModel {
	/** False while paused: the playhead stands still. */
	active(): boolean;
	/** Simulated ms per real ms at 1×. */
	pace(): number;
	speed(): number;
	traffic(): TrafficView | undefined;
	/** Runs the model until it covers `target` simulated ms and returns how far it got. */
	advance(target: number): number;
	/** Tells the UI the model changed. Called at most every `uiIntervalMs`. */
	changed(): void;
	/** Overrides the playhead, e.g. while a measurement drives the model at its own pace. */
	follow?(): number | undefined;
}

/** How often panels re-read the model. The floor itself redraws every frame from the traffic record. */
const uiIntervalMs = 100;

/**
 * Drives a model from animation frames: the playhead advances at the model's pace and speed, the model is
 * stepped just far enough to cover it, and the floor plays the traffic record at the playhead.
 */
export function startPaceLoop(model: PacedModel, clock = new PaceClock()) {
	let raf = 0, last = 0, notified = 0, dirty = false;
	function frame(now: number) {
		raf = requestAnimationFrame(frame);
		const dt = last ? now - last : 0;
		last = now;
		const followed = model.follow?.();
		if (followed !== undefined) {
			if (followed !== clock.playhead) {
				clock.jump(followed);
				dirty = true;
			}
		} else if (model.active()) {
			const target = clock.advance(dt, model.pace(), model.speed(), trafficAhead(model.traffic(), clock.playhead));
			const reached = model.advance(target);
			clock.hold(reached);
			dirty = true;
		} else clock.previous = clock.playhead;
		if (dirty && now - notified >= uiIntervalMs) {
			notified = now;
			dirty = false;
			model.changed();
		}
	}
	raf = requestAnimationFrame(frame);
	return { clock, stop: () => cancelAnimationFrame(raf) };
}
