import { animationFrameMs } from '../ui/animation-frames';
import { messageHopMs } from '../game/traffic';
import type { ReplayScale } from '../game/pace';
import { queueShutter } from '../pallet/vault';
import type { Mark } from '../pallet/works/types';
import { batchStroke, cacheStroke, detail, recoveryStroke, returnStroke, storageVisit, workerStroke } from '../pallet/works/replay-pace';

/** Gallery frame i is floor frame i. Every pose below is sampled on the
 * floor's 30 fps grid, with the stroke lengths the floor's replay pace gives
 * each kind of work. The gallery never invents its own timing. */
export const frameMs = animationFrameMs;

/** Screen ms at gallery frame i. */
export const at = (i: number) => i * animationFrameMs;

/** Frames that show a resting pose, then a stroke of `ms` from frame 1 to its end. */
export const span = (ms: number) => Math.ceil(ms / animationFrameMs - 1e-7) + 2;

/** Frames for a free-running loop of `ms`. */
export const cycle = (ms: number) => Math.max(1, Math.round(ms / animationFrameMs));

/** Progress through a stroke of `ms` that begins on frame 1. Frame 0 rests at -1. */
export const stroke = (i: number, ms: number) => (i ? Math.min(1, ((i - 1) * animationFrameMs) / ms) : -1);

/** Close-look strokes from the floor's replay pace. */
export const hopMs = detail * messageHopMs;
export const storageMs = storageVisit;
export const cacheMs = cacheStroke;
export const workMs = workerStroke;
export const returnMs = returnStroke;
export const batchMs = batchStroke;
export const recoveryMs = recoveryStroke;

/** The floor's detail rate for studies recorded in simulated ms. */
export const detailPace: ReplayScale = { screenAt: (t) => t * detail, simulatedAt: (t) => t / detail };
export const identityPace: ReplayScale = { screenAt: (t) => t, simulatedAt: (t) => t };

/** A study's own replay pace: each listed window of simulated ms gets the
 * screen ms the floor gives that kind of stroke, and the time between
 * windows plays at 1×, the way the floor stretches only its close looks. */
export function windowPace(windows: readonly (readonly [start: number, end: number, screenMs: number])[]): ReplayScale & { length(end: number): number } {
	const sim = [0], screen = [0];
	for (const [start, end, ms] of windows) {
		if (start > sim.at(-1)!) {
			screen.push(screen.at(-1)! + start - sim.at(-1)!);
			sim.push(start);
		}
		sim.push(end);
		screen.push(screen.at(-1)! + ms);
	}
	const map = (t: number, from: number[], to: number[]) => {
		let k = 1;
		while (k < from.length - 1 && t > from[k]) k++;
		const span = from[k] - from[k - 1];
		return span > 0 ? to[k - 1] + ((t - from[k - 1]) * (to[k] - to[k - 1])) / span : to[k - 1] + t - from[k - 1];
	};
	return {
		screenAt: (t) => (t >= sim.at(-1)! ? screen.at(-1)! + t - sim.at(-1)! : map(Math.max(0, t), sim, screen)),
		simulatedAt: (t) => (t >= screen.at(-1)! ? sim.at(-1)! + t - screen.at(-1)! : map(Math.max(0, t), screen, sim)),
		length(end) { return this.screenAt(end); },
	};
}

// Three requests reach the jamb 120 ms apart. Each amber shutter opens on
// the floor's own easing. Frame 0 has no backlog.
const arrivals: Mark[] = [0, 1, 2].map((n) => ({ at: 120 * n, key: n, pad: 0, op: 'wait', text: 'Queued' }));
export function backlog(frames: number) {
	return Array.from({ length: frames }, (_, i) => {
		if (!i) return 0;
		const now = at(i - 1);
		return queueShutter(arrivals.filter((m) => m.at <= now), identityPace, now, false);
	});
}
/** Fill all three shutters, hold the full backlog, then clear it at once as the floor does. */
export const shutterFrames = span(240 + 120) + cycle(300);
