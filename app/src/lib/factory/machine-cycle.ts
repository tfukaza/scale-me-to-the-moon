import { elapsedFrames } from '../ui/animation-frames';

/** Free-running mechanical loops only. Actions that represent a measured
 * operation sample its own start and end instead. The 24-pose lift shares
 * a shaft with six body poses, including through a pressure change. */
export const liftFrames = 24;
export const workHold = 3;
export const idleHold = 12;
export const workFrames = workHold * 6;

export function machineColumn(screenMs: number, working: boolean) {
	return Math.floor(elapsedFrames(screenMs) / (working ? workHold : idleHold)) % 6;
}
