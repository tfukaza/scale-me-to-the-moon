import { stamp } from '../cargo';
import type { WorkerTrace } from './worker-trace';
import frames from './printer.json';

export const printerArt = '/machines/pallet-printer.png';

/** The four wells share a lens. Each cassette rides its own shoe and
 * disappears behind the near wall when its measured render ends. */
export function printerFloor(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	y: number,
	capacity: number,
	worker: WorkerTrace | undefined,
	reduced: boolean,
) {
	stamp(c, sheet, x, y, frames.body[0]);
	const turn = reduced ? 0 : Math.floor(12 * (worker?.ratio ?? 0));
	stamp(c, sheet, x, y, frames.lens[worker?.busy ? turn + 1 : 0]);
	for (let i = 0; i < frames.centers.length; i++) {
		const center = x + frames.centers[i];
		const job = worker?.slots[i];
		stamp(c, sheet, center, y, frames.well[Number(i < capacity)]);
		if (job && worker) {
			const step = reduced ? 5 : Math.floor(12 * worker.progress[i]);
			stamp(c, sheet, center, y, (job.urgent ? frames.preview : frames.final)[step]);
		}
		stamp(c, sheet, center, y, frames.lip[Number(!!job)]);
	}
}
