import type { JackFacing } from '../../factory/ethernet-jack';
import { socketRise } from '../../factory/floor-cable';
import { serviceDeckRise } from '../../factory/deck-grid';
import type { Point } from '../../game/polyline';
import { cableSamples } from '../fiber';
import { flightTint } from './flight-light';
import type { FlightTrace } from './flight-trace';
import { lightFiberChannel, paintFiberChannel } from './roof-fibers';
import { serviceLayout, serviceReplyStart, serviceRow } from './service-grid';
import type { Mark } from './types';
import { atOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';

interface Dispatch {
	readonly start: number;
	readonly end: number;
	readonly tint: string;
}

export interface ServiceChannel {
	readonly path: ReturnType<typeof cableSamples>;
	readonly dispatches: readonly Dispatch[];
}

/** Lead from the Reply bed through the spare row, then approach the
 * receiver perpendicular to its wall at the shared socket height. */
function replyPath(camera: WorkshopCamera, base: Foundation, anchor: Point, side: JackFacing) {
	const jack = camera.onPlane(anchor, 0);
	const reply = atOffset(base, serviceLayout.width / 2 - 0.5, serviceRow, serviceDeckRise + socketRise);
	const channel = { ...reply, v: reply.v + (jack.v < reply.v ? -1 : 1), z: serviceDeckRise + 3 };
	const inside = { ...jack, z: channel.z,
		u: jack.u + (side === 'left' ? 0.5 : side === 'right' ? -0.5 : 0),
		v: jack.v + (side === 'top' ? 0.5 : side === 'bottom' ? -0.5 : 0),
	};
	const corner = { ...channel, u: inside.u };
	const seat = camera.pixel({ ...jack, z: socketRise });
	const samples = cableSamples([camera.pixel(reply), camera.pixel(channel), camera.pixel(corner), camera.pixel(inside),
		camera.pixel({ ...jack, z: channel.z }), seat]);
	samples.push(seat);
	return samples.map(p => ({ ...p, thin: true }));
}

export function serviceChannel(
	camera: WorkshopCamera, base: Foundation, anchor: Point, side: JackFacing,
	marks: readonly Mark[], traffic: FlightTrace, usesContact: (cable: number) => boolean,
): ServiceChannel {
	const work = new Map<string, Mark | null>();
	for (const mark of marks) {
		if (mark.pad !== base.pad || mark.op !== 'work' || mark.completesService ||
			mark.until === undefined || mark.until <= mark.at) continue;
		const key = mark.until + '/' + mark.key;
		work.set(key, work.has(key) ? null : mark);
	}
	const dispatches: Dispatch[] = [];
	for (const leg of traffic.legs) {
		if ((leg.mark.loss?.from ?? leg.mark.from) !== base.pad || !usesContact(leg.cable) || leg.end <= leg.start) continue;
		const job = work.get(leg.start + '/' + leg.mark.key);
		if (!job) continue;
		const request = job.inFlight ?? job.request, payload = leg.mark.inFlight ?? leg.mark.request;
		if (request && payload && request !== payload) continue;
		if (job.deliveryId !== undefined && leg.mark.deliveryId !== undefined && job.deliveryId !== leg.mark.deliveryId) continue;
		// The local pulse starts as the pallet enters the Reply well
		// and reaches the jacket on its measured departure.
		dispatches.push({
			start: job.at + (leg.start - job.at) * serviceReplyStart,
			end: leg.start,
			tint: flightTint(leg, traffic.duplex.has(leg.cable)),
		});
	}
	return { path: replyPath(camera, base, anchor, side), dispatches };
}

export function paintServiceChannels(
	ctx: CanvasRenderingContext2D, channels: readonly ServiceChannel[], now: number, reduced: boolean,
) {
	for (const { path } of channels) paintFiberChannel(ctx, path);
	for (const { path, dispatches } of channels) {
		let lo = 0, hi = dispatches.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (dispatches[mid].end <= now) lo = mid + 1;
			else hi = mid;
		}
		const active = dispatches[lo];
		if (active && now >= active.start)
			lightFiberChannel(ctx, path, (now - active.start) / (active.end - active.start), active.tint, reduced);
	}
}
