import { turntable } from '../pallet/works/modem';
import { WorkshopCamera, atOffset } from '../pallet/works/workshop-camera';
import { cell, source } from './layout';
import { modemLead } from '../pallet/works/modem-lead';
import type { LightSample } from '../factory/cable-pulse';

// One straight run of fabric meets the end of the common crane adapter.
// Its off-board tiles are part of the public jack, never extra network hops.
const camera = new WorkshopCamera({ w: 0, h: 0 });
const socket = cell(source);
const jack = { u: socket.x - 16, v: socket.y - 13, z: 0 };
const origin = camera.pixel(jack);
export const apron = Array.from({ length: 5 }, (_, i) => atOffset(jack, 0, -1 - i, 0));
export const base = apron[apron.length - 1];
const { rig } = turntable(camera, base);
export const dock = camera.pixel(base);
export const bounds = {
	left: dock.x + Math.min(...rig.frames.map(frame => frame[4])),
	right: dock.x + 48,
	top: dock.y + Math.min(...rig.frames.map(frame => frame[5])),
};

// The fabric under the apron and the workshop's crane share one hop.
function strand(path: number[]) {
	const plug = { x: dock.x, y: dock.y - 5 };
	const points = modemLead(plug, dock, path);
	const approach: LightSample[] = [];
	const span = Math.round(Math.hypot(plug.x - origin.x, dock.y - origin.y));
	for (let i = 0; i < span; i++) approach.push({
		x: Math.round((plug.x - origin.x) * i / span),
		y: -5 + Math.round((dock.y - origin.y) * i / span),
	});
	for (const point of points) approach.push({ ...point, x: point.x - origin.x, y: point.y - origin.y });
	return approach;
}
const leads = rig.paths.map(([outbound, inbound]) => ({
	transmit: strand(outbound),
	receive: strand(inbound).reverse(),
}));
export function orbitalPath(incoming: boolean, pose: number): readonly LightSample[] {
	return incoming ? leads[pose].receive : leads[pose].transmit;
}
