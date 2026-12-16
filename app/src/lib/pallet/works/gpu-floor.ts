import { aperture, box, stamp } from '../cargo';
import { elapsedFrames } from '../../ui/animation-frames';
import type { WorkerTrace } from './worker-trace';
import frames from './gpu.json';

export const gpuArt = '/machines/pallet-gpu.png';

// Four seats in deck order. The pitch on both axes is one full tile.
// The two near jaws of each socket cover the load but not the next socket.
const sockets = [[0, -12], [-24, 2], [24, 2], [0, 16]] as const;
export function gpuFloor(
	c: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number,
	count: number, trace: WorkerTrace | undefined, now: number, screen: number, reduced: boolean,
) {
	stamp(c, image, x, y, frames.base[0]);
	const spinning = !reduced && trace?.busy;
	stamp(c, image, x, y, frames.fan[spinning ? elapsedFrames(screen) % frames.fan.length : 0]);
	for (let i = 0; i < sockets.length; i++) {
		const u = x + sockets[i][0], v = y + sockets[i][1];
		stamp(c, image, u, v, frames.seat[Number(i < count)]);
		if (i >= count) continue;
		const job = trace?.slots[i];
		if (job) {
			const progress = trace!.progress[i];
			const depth = reduced ? 0 : Math.round(25 * Math.max(0, 1 - Math.min(progress, 1 - progress) * 6));
			const surface = v - 16 - 24;
			aperture(c, u, surface, 14);
			box(c, u, surface + 7 + depth, job.stockKey ?? job.key, job.version ?? 1);
			c.restore();
		}
		const decoding = job?.firstTokenAt !== undefined && now >= job.firstTokenAt;
		stamp(c, image, u, v, frames.jaw[!job ? 0 : decoding ? 2 : 1]);
	}
}
