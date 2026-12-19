import { stamp } from '../cargo';
import { alarm, base, faces, hands, keys } from './address-clock.json';
import type { AddressTrace } from './address-trace';

export const clockArt = '/machines/address-clock.png';
export const clockFrame = base;

/** Rear bracket on the crew's stand. Once the lease expires the shutter
 * falls. Only a subsequent lookup can put a new address in the window. */
export function drawAddressClock(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number,
	trace: AddressTrace, now: number,
) {
	stamp(c, art, x, y, base);
	const call = trace.visit(now)?.call;
	if (!call?.address || call.expires <= now) return;
	const fraction = (call.expires - now) / (call.expires - call.issued);
	const index = keys.indexOf(call.address[0].toUpperCase());
	stamp(c, art, x, y, faces[index < 0 ? faces.length - 1 : index]);
	stamp(c, art, x, y, hands[Math.round(fraction * (hands.length - 1))]);
	if (!call.admitted) stamp(c, art, x, y, alarm);
}
