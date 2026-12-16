import { floorAspectRatio } from '../../factory/isometric';
import { stamp } from '../cargo';
import type { Flight, FlightTrace } from './flight-trace';
import { groundOffset } from './workshop-camera';
import frames from './wan.json';

export const wanArt = '/machines/pallet-wan.png';

// The inlet serializes the measured transmission. The outgoing light then
// follows the same propagation interval as its external fiber. Exclude the
// fading optical tail and retire canceled calls at their original deadline.
export function wanPosition(pad: number, f: Flight, now: number) {
	if (now < f.start || now >= (f.stopped ?? f.end) || now >= f.end) return -1;
	if (f.mark.pad === pad) return 0;
	if (f.mark.from !== pad) return -1;
	return (now - f.start) / (f.end - f.start);
}

export function wanMode(pad: number, on: boolean, flights: FlightTrace, now: number) {
	if (!on) return 'open';
	for (const [key, cuts] of flights.cuts) {
		if ((cuts[0].pad === pad || cuts[0].cutFrom === pad) && flights.disconnected(key, now)) return 'fault';
	}
	return 'ready';
}

// Both guides share the model's x axis and sit above the steel backplane.
const up = Math.sqrt(1 - floorAspectRatio * floorAspectRatio);
const rails = [-16, 16].map(z => Array.from({ length: 33 }, (_, index) => {
	const u = z < 0 ? index - 16 : 16 - index;
	return {
		x: Math.round((u - z) / Math.SQRT2),
		y: Math.round((u + z) * floorAspectRatio / Math.SQRT2 - 44 * up) - groundOffset,
	};
}));
const indicators = [-1, 1].map(side => Array.from({ length: 5 }, (_, j) => {
	const u = side * 36, z = side * 16 + (j - 2) * 4;
	return {
		x: Math.round((u - z) / Math.SQRT2),
		y: Math.round((u + z) * floorAspectRatio / Math.SQRT2 - 60.6 * up) - groundOffset,
	};
}));

export function wanFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	pad: number, on: boolean, flights: FlightTrace, now: number, reduced: boolean,
) {
	const mode = wanMode(pad, on, flights, now);
	const housing = frames[mode];
	let sending = 0, receiving = 0;
	const ink = c.fillStyle;
	stamp(c, sheet, x, y, housing.case);
	if (mode === 'ready') {
		for (const f of flights.visible) {
			const t = wanPosition(pad, f, now);
			if (t < 0) continue;
			const reply = f.mark.op === 'reply';
			// The near jaw occludes the start of a return. Its contact bank
			// shows serialization and stays latched through propagation.
			const bars = f.mark.pad === pad && !reduced
				? 1 + Math.floor(4 * (now - f.start) / (f.end - f.start)) : 5;
			if (reply) receiving = Math.max(receiving, bars);
			else sending = Math.max(sending, bars);
			const path = rails[Number(reply)];
			const head = reduced && t > 0 ? 16 : Math.round(t * 32);
			for (let j = Math.max(0, head - 11); j <= head; j++) {
				const p = path[j];
				c.fillStyle = reply ? '#76c6ff' : '#70edb5';
				c.fillRect(x + p.x - 2, y + p.y - 2, 5, 5);
			}
			const tip = path[head];
			c.fillStyle = '#fffcdf';
			c.fillRect(x + tip.x - 1, y + tip.y - 1, 3, 3);
		}
	}
	stamp(c, sheet, x, y, housing.front);
	for (let i = 0; i < 2; i++) {
		const bars = i ? receiving : sending;
		if (!bars) continue;
		c.fillStyle = i ? '#76c6ff' : '#70edb5';
		for (let j = 0; j < bars; j++) {
			const p = indicators[i][j];
			c.fillRect(x + p.x - 1, y + p.y - 1, 3, 2);
		}
	}
	c.fillStyle = ink;
}
