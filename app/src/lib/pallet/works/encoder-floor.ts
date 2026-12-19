import { box, boxSeat, stamp } from '../cargo';
import { cartonTab } from '../queue-carton';
import type { EncoderTrace } from './encoder';
import type { ReplayPace } from './replay-pace';
import { taskProgress } from './task-machine';
import { fullModel, gridLoad } from './grid-cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import type { Mark } from './types';
import frames from './encoder.json';

export const encoderArt = '/machines/pallet-encoder.png';

function carton(c: CanvasRenderingContext2D, x: number, y: number, job: Mark, focus?: number) {
	box(c, x, y + boxSeat, job.stockKey ?? job.key, job.version ?? 1);
	if (focus !== undefined && job.deliveryId === focus) cartonTab(c, x, y);
}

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
	cargo: HTMLImageElement,
	focus?: number,
) {
	const { slots, archive } = trace.fitting;
	const { active, read, rejected, saving, transfer } = trace;
	const stored = trace.proof(focus);
	const base = y - groundOffset;
	const age = stored ? screen - pace.screenAt(stored.at) : Infinity;
	const reject = rejected && rejected.at >= (trace.stored?.at ?? 0) && screen - pace.screenAt(rejected.at) < 580;
	const readAge = read && read.at > (trace.stored?.at ?? -1) ? screen - pace.screenAt(read.at) : Infinity;
	const reading = readAge < 440;
	// Lower the previous master as the next write closes. Leave it on
	// the bed until the exact commit, including an unfinished last write.
	const closing = saving && focus === undefined ? pace.screenAt(saving.until!) - screen : Infinity;
	const lift = !stored ? 0 : reduced ? 5 : 1 + Math.min(4, Math.floor(Math.max(0, Math.min(age, closing)) / 65));
	// A slowed fiber crossing can occupy most of the first service's
	// screen time. Sweep the head evenly between the same endpoints.
	let phase = 5;
	if (active && !reduced) {
		const ratio = taskProgress(active, trace.visibleSince ?? active.at, pace, screen);
		phase = Math.min(11, Math.floor(12 * ratio));
	}
	stamp(c, sheet, x, y, frames.body[!slots ? 0 : archive ? 2 : 1]);
	// Keep the same load on the last carriage stop during the crossing.
	// Its roller gate takes the carton inside while S3 performs the write.
	let opening = 0;
	if (transfer) {
		const start = pace.screenAt(transfer.at);
		const length = pace.screenAt(transfer.until!) - start;
		const p = reduced ? 0.42 : length > 0 ? Math.max(0, (screen - start) / length) : 0;
		const feed = Math.min(frames.transfer.length - 1, Math.max(0, Math.round((p - 0.1) * 18)));
		opening = Math.round(5 * Math.max(0, Math.min(1, p * 5, (1 - p) * 4)));
		const [u, v] = frames.mounts.feed[feed];
		stamp(c, sheet, x, y, frames.transfer[feed]);
		carton(c, x + u, base + v, transfer, focus);
	}
	stamp(c, sheet, x, y, frames.locker[opening]);
	stamp(c, sheet, x, y, frames.out[lift]);
	if (stored) {
		const [u, v] = frames.mounts.output[lift];
		if (archive && stored.product === 'encoded') {
			gridLoad(c, cargo, fullModel + 2, x + u, base + v, focus !== undefined && stored.deliveryId === focus);
		} else box(c, x + u, base + v + boxSeat, stored.stockKey ?? stored.key, stored.version ?? 1, stored.product === 'encoded');
	}
	stamp(c, sheet, x, y, frames.cap[reject ? 3 : reading ? 2 : stored ? 1 : 0]);
	if (saving && !transfer) {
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
		carton(c, x + u, base + v, active, focus);
	}
	if (slots) stamp(c, sheet, x, y, frames.transport[active ? phase + 1 : 0]);
	stamp(c, sheet, x, y, frames.lip[0]);
	for (let n = 0; n < slots; n++) {
		const selected = focus !== undefined && trace.slots[n]?.deliveryId === focus;
		stamp(c, sheet, x, y, frames.ports[n + (selected ? 16 : trace.lights & (1 << n) ? 8 : 0)]);
	}
}
