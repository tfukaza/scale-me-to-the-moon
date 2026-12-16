import { messageHopMs } from '../../game/traffic';
import { packet, stamp } from '../cargo';
import type { Mark } from './types';
import frames from './gate.json';

export const gateArt = '/machines/pallet-gate.png';
const slope = 14 / 24;
const vertical = Math.sqrt(1 - slope * slope);
const offsets = Array.from({ length: 63 }, (_, i) => {
	const u = i - 31; // along the bed, v = 20 on the model
	return {
		x: Math.round((u - 20) / Math.SQRT2),
		y: Math.round((u + 20) * slope / Math.SQRT2 - 26.6 * vertical),
	};
});

const ease = (t: number) => t * t * (3 - 2 * t);

/** An instantaneous routing decision moves the slip during the outbound
 * hop. The gate has no service reservation. Its stroke ends at arrival. */
export function gateFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	mark: Mark | undefined, now: number, reduced: boolean,
) {
	stamp(c, sheet, x, y, frames.case[0]);
	const age = mark ? now - mark.at : Infinity;
	const mode = age >= 0 && age < messageHopMs ? mark?.gate : undefined;
	const t = reduced ? 0.5 : Math.min(1, Math.max(0, age / messageHopMs));
	const reverse = mode === 'return';
	const stop = mode === 'refuse' || mode === 'unwired';
	const opening = !mode || stop ? 0 : Math.round(8 * ease(Math.min(1, 3 * Math.min(t, 1 - t))));
	function slide(u: number) {
		const seat = offsets[Math.round(u) + 31];
		// A slip emerges through the left slot, remaining at native scale.
		// The response uses the opposite entrance and the same guides.
		const sink = Math.round(13 * (1 - Math.min(1, 5 * Math.min(t, 1 - t))));
		const bottom = y - 16 + seat.y + 5;
		if (sink) {
			c.save();
			c.beginPath();
			c.rect(x - 64, bottom - 40, 128, 40);
			c.clip();
		}
		packet(c, x + seat.x, bottom + sink, mark!.stockKey ?? mark!.key, false);
		if (sink) c.restore();
	}
	if (mode) {
		if (stop || mode === 'split') slide(-31 + 17 * Math.sin(t * Math.PI));
		if (!stop) slide((reverse ? -1 : 1) * (62 * ease(t) - 31));
	}
	stamp(c, sheet, x, y, frames.latch[opening]);
	stamp(c, sheet, x, y, frames.front[!mode ? 0 : stop || mode === 'split' ? 1 : reverse ? 3 : 2]);
}
