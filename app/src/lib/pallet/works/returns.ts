import { stamp } from '../cargo';
import type { Mark } from './types';
import { frames, sockets } from './returns.json';

export const returnArt = '/machines/pallet-return.png';
const skin = { primary: 1, secondary: 2, cache: 3, missing: 4 };

/** A replacement receiving deck on the same four crane posts. Records rise
 * out of their sockets after delivery. A red stop leaves a missing key open.
 * Every bay remains readable at the exact reply instant and after the lift. */
export function receive(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	y: number,
	card: Mark | undefined,
	elapsed: number,
	still: boolean,
) {
	const top = y - 137;
	stamp(c, sheet, x, top, frames[0][0]);
	if (!card?.slip) return;
	const { bays, late } = card.slip;
	const phase = still ? 5 : Math.min(5, Math.floor(elapsed * 10));
	for (let i = 0; i < bays.length && i < sockets.length; i++) {
		const [dx, dy] = sockets[i];
		stamp(c, sheet, x + dx, top + dy, frames[skin[bays[i].via]][phase]);
	}
	if (late) stamp(c, sheet, x - 39, top - 5, frames[5][phase]);
}
