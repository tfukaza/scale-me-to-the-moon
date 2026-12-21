import { fps } from '../../ui/animation-rate.json';

/**
 * Every pose index in the world is computed here.
 *
 * The world is drawn 30 times a second of stage time (the playhead at 1×: `stageOf` in `game/pace.ts`), and a moving
 * sprite shows a new picture on every one of those frames in which its motion crosses an art pixel. So a strip has
 * at least one pose for each frame its motion lasts at 1×, or one for each art pixel it travels when that is fewer.
 * No pose is held by a timer: a pose is a function of stage time (a loop) or of a recorded span's progress (a stroke).
 */
export const stageFps = fps;
export const stageFrameMs = 1000 / fps;

/** A strip of poses and how long one pass of it lasts at 1×, in stage ms. */
export interface Clip {
	readonly poses: number;
	readonly ms: number;
}

/** A loop that shows one pose each frame at 1×. */
export const perFrame = (poses: number): Clip => ({ poses, ms: poses * stageFrameMs });

/** The loop a building runs while it has work, and while it is overloaded. */
export const machineLoop = perFrame(16);

/** The pose of a mechanism that cycles, at stage time `stage`. `rate` quickens it; a rate of 0 holds the first pose. */
export function loopPose(stage: number, clip: Clip, rate = 1) {
	// Tolerate roundoff from accumulated thirds of a millisecond, so a pose does not repeat just before a frame boundary.
	return Math.floor(stage * rate * clip.poses / clip.ms + 1e-7) % clip.poses;
}

/** The pose of a loop `phase` of the way round, from 0 to 1. */
export function phasePose(phase: number, poses: number) {
	return Math.floor(phase * poses + 1e-7) % poses;
}

/** The pose of a part `progress` of the way through its stroke: -1 at rest, and the last pose at the end. */
export function strokePose(progress: number, poses: number) {
	return progress <= 0 ? -1 : Math.min(poses, Math.ceil(progress * poses - 1e-7)) - 1;
}

/** How far a part that only slides has gone, in whole art pixels of its `travel`. */
export function slidePx(progress: number, travel: number) {
	return Math.round(Math.max(0, Math.min(1, progress)) * travel);
}
