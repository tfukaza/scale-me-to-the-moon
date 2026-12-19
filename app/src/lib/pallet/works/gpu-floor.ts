import { aperture, box, boxSeat, stamp } from '../cargo';
import { elapsedFrames } from '../../ui/animation-frames';
import type { ReplayScale } from '../../game/pace';
import { tileSize, type RimPort } from '../../factory/topology';
import { groundOffset, halfTile } from '$lib/render/workshop-camera';
import type { Mark } from './types';
import type { WorkerTrace } from './worker-trace';
import frames from './gpu.json';

export const gpuArt = '/machines/pallet-gpu.png';
export const gpuBody = frames.base;
export const gpuFeederPort: RimPort = { side: 'left', offset: frames.feeder[1] * tileSize };
export const gpuOutputPort: RimPort = { side: 'left', offset: frames.output[1] * tileSize };
export const gpuFlags = [frames.flag[0], frames.flag[0], frames.flag[1], frames.flag[2]];

// Four mounts in deck order, one whole tile apart. The manifold occupies
// the back edge, so the bank sits two pixels forward of the centreline.
export const gpuSockets = [
	{ x: 0, y: 2 - 2 * halfTile.y },
	{ x: -2 * halfTile.x, y: 2 },
	{ x: 2 * halfTile.x, y: 2 },
	{ x: 0, y: 2 + 2 * halfTile.y },
];
export const gpuSill = 24;
const { receive, prefill, decode, release } = frames;
const intake = 0.42;

function stroke<T>(poses: readonly T[], phase: number) {
	return poses[Math.min(poses.length - 1, Math.floor(phase * poses.length))];
}

export function gpuPose(
	slot: number, count: number, installed: number, job: Mark | undefined,
	now: number, reduced: boolean, clearing: number,
) {
	if (slot >= installed) return frames.blank;
	if (slot >= count) return frames.failed;
	if (!job || now < job.at)
		return clearing >= 0 ? stroke(release, clearing) : frames.ready;
	const first = job.decodeAt ?? job.serviceEnd ?? job.until ?? Infinity;
	if (now < first) {
		const t = reduced ? 1 : (now - job.at) / (first - job.at);
		return t < intake ? stroke(receive, t / intake) : stroke(prefill, (t - intake) / (1 - intake));
	}
	// One light at the start of decode. Keep the carton locked even when
	// the journal cuts off in the middle of the remaining stream.
	const end = job.serviceEnd ?? job.until ?? first;
	const t = end > first ? (now - first) / (end - first) : 1;
	return stroke(decode, t);
}

export function gpuClearing(
	trace: WorkerTrace | undefined, spent: ReturnType<WorkerTrace['socketRelease']>, screen: number, pace?: ReplayScale,
) {
	if (!spent || !pace) return -1;
	const start = pace.screenAt(spent.until);
	const next = trace?.socketReplacement(spent);
	const end = Math.min(start + 235, next ? pace.screenAt(next.at) : Infinity);
	return end > start && screen >= start && screen < end ? (screen - start) / (end - start) : -1;
}

export function gpuFloor(
	c: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number,
	count: number, trace: WorkerTrace | undefined, now: number, screen: number, reduced: boolean,
	installed = count, tracedSlot?: number, pace?: ReplayScale,
) {
	stamp(c, image, x, y, gpuBody);
	const fan = !reduced && trace?.busy ? elapsedFrames(screen) % (frames.fan.length + 1) : 0;
	if (fan) stamp(c, image, x, y, frames.fan[fan - 1]);
	for (let i = 0; i < gpuSockets.length; i++) {
		const u = x + gpuSockets[i].x, v = y + gpuSockets[i].y;
		const job = trace?.slots[i];
		const spent = !job && !reduced && pace ? trace?.socketRelease(i) : undefined;
		const clearing = gpuClearing(trace, spent, screen, pace);
		const pose = gpuPose(i, count, installed, job, now, reduced, clearing);
		if (!('back' in pose)) {
			stamp(c, image, u, v, pose);
			continue;
		}
		stamp(c, image, u, v, pose.back);
		const load = job ?? spent;
		if (load) {
			const top = v - groundOffset - pose.lift;
			const sill = v - groundOffset - gpuSill;
			if (top > sill) aperture(c, u, sill, 14);
			box(c, u, top + boxSeat, load.stockKey ?? load.key, load.version ?? 1);
			if (top > sill) c.restore();
		}
		stamp(c, image, u, v, pose.jaw);
		if (tracedSlot === i) stamp(c, image, u, v, gpuFlags[i]);
	}
}
