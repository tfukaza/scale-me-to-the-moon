import { stamp } from '../cargo';
import { racks, work, read, idle, breathe, jam, pitch } from './processor.json';

export const processorArt = '/machines/pallet-processor.png';

/** The crank follows one actual service stroke. A rejected input trips the
 * relief flap only when the current stroke is clear. All heights share a head. */
export function processor(
	c: CanvasRenderingContext2D,
	atlas: HTMLImageElement,
	x: number,
	y: number,
	tier: number,
	time: number,
	progress: number | undefined,
	failed: boolean,
	reduced: boolean,
	lookup: boolean,
) {
	const stack = Math.min(racks.length, Math.max(1, tier)) - 1;
	stamp(c, atlas, x, y, racks[stack]);
	const top = y - stack * pitch;
	if (progress === undefined) {
		const rest = failed ? jam : !reduced && time % 960 > 886 ? breathe : idle;
		stamp(c, atlas, x, top, rest);
		return;
	}
	const phase = reduced ? 12 : Math.min(work.length - 1, Math.floor(progress * work.length));
	stamp(c, atlas, x, top, work[phase]);
	const tray = read[phase];
	if (lookup && tray) stamp(c, atlas, x, top, tray);
}
