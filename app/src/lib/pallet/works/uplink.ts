import { stamp } from '../cargo';
import { frames, sockets } from './uplink.json';
import { frames as pieces } from './parts.json';
import { frames as stops } from './returns.json';
import type { Mark } from './types';

export const uplinkArt = '/machines/pallet-uplink.png';

// A dispatch only knows the input. Lift the actual delivery on reply and
// expose the paper docket. A missing item trips its own mechanical stop.
export function uplink(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	returns: HTMLImageElement,
	x: number,
	y: number,
	preview: Mark | undefined,
	delivery: Mark | undefined,
	phase: number,
) {
	const order = delivery ? delivery.order : preview?.request?.order;
	const bad = delivery?.slip && (!delivery.slip.complete || delivery.slip.late);
	const step = delivery ? phase : 0;
	stamp(c, machine, x, y, frames[step && bad ? step + 5 : step]);
	if (!order) return;
	const nests = sockets[step];
	for (let i = 0; i < nests.length && i < order.wells.length; i++) {
		const well = order.wells[i];
		const [dx, dy] = nests[i];
		if (well.actual) stamp(c, parts, x + dx, y + dy, pieces[well.actual.part][step]);
		else if (well.wanted) stamp(c, returns, x + dx, y + dy, stops[4][step]);
	}
}
