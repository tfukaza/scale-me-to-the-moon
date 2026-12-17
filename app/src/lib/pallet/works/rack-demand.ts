import { rackEdge } from './pod-rack';
import type { Fitted } from './types';
import { atOffset, groundOffset, halfTile, type Foundation, type WorkshopCamera } from './workshop-camera';

type Host = NonNullable<Fitted['host']>;
type Placement = Host['placements'][number];
const pitch = halfTile.x;
const slope = (dx: number) => Math.round(dx * halfTile.y / pitch);

/** An open fitting gauge beside the last free socket. Its teeth have the
 * same pitch and return bend as the rack. No blade or cargo sits on it. */
function outline(capacity: number, units: number, returning: boolean) {
	const { mounts, width, end } = rackEdge(Math.max(capacity, units));
	// Approach the end of a returning row along -u. A single row has
	// its transfer bed to the right, so approach from behind along -v.
	const teeth = mounts.slice(-units).map(({ dx, dy }) => ({
		x: returning ? end.dx - dx - 3 * pitch : dx - end.dx + 4 * pitch,
		y: returning ? end.dy - dy - 3 * halfTile.y : dy - end.dy - 4 * halfTile.y,
	}));
	const reach = width + pitch;
	let left = 0, top = 0, right = 0, bottom = 0;
	for (const { x, y } of teeth) {
		left = Math.min(left, x - reach - 1);
		top = Math.min(top, y - slope(reach) - 1);
		right = Math.max(right, x + reach + 2);
		bottom = Math.max(bottom, y + slope(reach) + 3);
	}
	const art = document.createElement('canvas');
	art.width = right - left;
	art.height = bottom - top;
	const c = art.getContext('2d')!;
	// Trace both edges on the native 12:7 lattice. All sockets share one
	// dark keyline, including the seam between two adjoining openings.
	for (const shadow of [true, false]) {
		const line = (x: number, y: number, light: boolean) => {
			c.fillStyle = shadow ? '#0b1420' : light ? '#ffce92' : '#ef925c';
			c.fillRect(x - left - Number(shadow), y - top - Number(shadow), shadow ? 3 : 1, shadow ? 4 : 2);
		};
		for (const { x, y } of teeth) {
			for (const side of [-1, 1]) {
				for (let v = -pitch; v <= pitch; v++)
					line(x + side * width - v, y + slope(side * width + v), side > 0);
				for (let u = -width; u <= width; u++)
					line(x + u - side * pitch, y + slope(u + side * pitch), side > 0);
			}
		}
		// A short arrow across the gap stops outside the actual socket.
		const tip = returning ? pitch : pitch + 6;
		const sign = returning ? -1 : 1;
		for (let i = 0; i <= 6; i++) {
			line(sign * (tip + i), -slope(tip) + Math.round(i / 3), true);
			line(sign * (tip + Math.round(i / 3)), -slope(tip) - i, true);
			line(sign * (tip + 1 + Math.round(i / 3)), -slope(tip) - i, true);
		}
	}
	return { art, left, top };
}

function shortfall({ waiting }: Placement) {
	return waiting && waiting.free > 0 && waiting.free < waiting.units ? waiting.units : 0;
}

export function rackDemand(camera: WorkshopCamera, base: Foundation, host: Host) {
	const { placements } = host;
	if (host.capacity < 2 || host.capacity > 10 || !placements.some(shortfall)) return;
	const { end, returning } = rackEdge(host.capacity);
	// The scheduler packs from the first mount. The final mount remains
	// open on a partial fit, even when other Pods change places on release.
	// The empty contacts sit 16 native pixels above the 38-pixel chassis.
	const lid = camera.anchor(atOffset(base, 0, 0, groundOffset + 38 + 16));
	const gauges = new Map<number, ReturnType<typeof outline>>();
	for (const state of placements) {
		const units = shortfall(state);
		if (units && !gauges.has(units)) gauges.set(units, outline(host.capacity, units, returning));
	}
	let i = 0;
	return (c: CanvasRenderingContext2D, now: number) => {
		while (i && placements[i].at > now) i--;
		while (i + 1 < placements.length && placements[i + 1].at <= now) i++;
		const gauge = gauges.get(shortfall(placements[i]));
		if (gauge && placements[i].at <= now)
			c.drawImage(gauge.art, lid.x + end.dx + gauge.left, lid.y + end.dy + gauge.top);
	};
}
