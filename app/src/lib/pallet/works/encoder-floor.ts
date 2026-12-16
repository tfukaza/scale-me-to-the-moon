import { box, stamp } from '../cargo';
import type { EncoderTrace } from './encoder';
import type { ReplayPace } from './replay-pace';
import { taskProgress } from './task-machine';
import frames from './encoder.json';

export const encoderArt = '/machines/pallet-encoder.png';

/** Reel transport on the left, last completed local or archived output on
 * the right. The bed, shoe, shutter and retaining lip share a single datum. */
export function encoderFloor(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	y: number,
	trace: EncoderTrace,
	screen: number,
	pace: ReplayPace,
	reduced: boolean,
) {
	const { slots, archive } = trace.fitting;
	const { active, stored, read, rejected, saving } = trace;
	const age = stored ? screen - pace.screenAt(stored.at) : Infinity;
	const reject = rejected && rejected.at >= (stored?.at ?? 0) && screen - pace.screenAt(rejected.at) < 580;
	const readAge = read && read.at > (stored?.at ?? -1) ? screen - pace.screenAt(read.at) : Infinity;
	const reading = readAge < 440;
	const lift = !stored ? 0 : reduced ? 5 : Math.min(5, 1 + Math.floor(age / 65));
	// A slowed fiber crossing can occupy most of the first service's
	// screen time. Sweep the head evenly between the same endpoints.
	let phase = 5;
	if (active && !reduced) {
		const ratio = taskProgress(active, trace.visibleSince ?? active.at, pace, screen);
		phase = Math.min(11, Math.floor(12 * ratio));
	}
	stamp(c, sheet, x, y, frames.body[!slots ? 0 : archive ? 2 : 1]);
	stamp(c, sheet, x, y, frames.out[lift]);
	if (stored) {
		const [u, v] = frames.mounts.output[lift];
		box(c, x + u, y - 16 + v + 7, stored.stockKey ?? stored.key, stored.version ?? 1, stored.product === 'encoded');
	}
	stamp(c, sheet, x, y, frames.cap[reject ? 3 : reading ? 2 : age < 580 ? 1 : 0]);
	if (saving) {
		const elapsed = screen - pace.screenAt(saving.at);
		const travel = pace.screenAt(saving.until!) - pace.screenAt(saving.at);
		const closed = reduced ? 0 : Math.min(3, Math.floor((4 * elapsed) / travel));
		stamp(c, sheet, x, y, frames.drawer[7 - closed]);
	} else if (reading) {
		const pull = reduced ? 3 : Math.floor(Math.min(readAge, 440 - readAge) / 56);
		stamp(c, sheet, x, y, frames.drawer[pull]);
	}
	if (active) {
		stamp(c, sheet, x, y, frames.shoe[phase]);
		const [u, v] = frames.mounts.input[phase];
		box(c, x + u, y - 16 + v + 7, active.stockKey ?? active.key, active.version ?? 1);
	}
	if (slots) stamp(c, sheet, x, y, frames.transport[active ? phase + 1 : 0]);
	stamp(c, sheet, x, y, frames.lip[0]);
	for (let n = 0; n < slots; n++) stamp(c, sheet, x, y, frames.ports[n + (trace.lights & (1 << n) ? 8 : 0)]);
}
