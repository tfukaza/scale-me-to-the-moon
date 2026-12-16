import { jobs } from '../receipts.json';
import { packet, stamp } from '../cargo';
import type { DockTrace } from './dock-trace';
import { frames, sockets, holds } from './uplink.json';
import { frames as pieces } from './parts.json';
import { frames as stops } from './returns.json';
import { receiptRack } from './returns';
import { packetContents, type Mark } from '../../game/packet-mark';

export const uplinkArt = '/machines/pallet-uplink.png';

// A dispatch only knows the input. Lift the actual delivery on reply and
// expose the paper docket. A missing item trips its own mechanical stop.
export function uplink(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	returns: HTMLImageElement,
	paper: HTMLImageElement,
	x: number,
	y: number,
	preview: Mark | undefined,
	delivery: Mark | undefined,
	phase: number,
	now: number,
	idleContents?: Mark['contents'],
	dock?: DockTrace,
) {
	const bad = delivery?.op === 'drop' || (delivery?.slip && (!delivery.slip.complete || delivery.slip.late));
	const step = delivery ? phase : 0;
	stamp(c, machine, x, y, frames[step && bad ? step + 5 : step]);
	if (dock)
		for (let i = 0; i < dock.pending.length; i++) {
			const { request, band } = dock.pending[i];
			const [u, v] = holds[i];
			packet(c, x + u, y - 16 + v + 5, band, request.operation !== 'Read');
		}
	// A save prints proof of the committed parts. Only a clone brings them back.
	if (delivery?.stage === 'Save receipt') return;
	// Keep the dispatch inspectable in transit, but clear its physical lift.
	const request = preview?.request;
	const order = delivery ? delivery.order : request && now <= request.at ? request.order : undefined;
	const nests = sockets[step];
	const load = delivery ?? preview;
	if ((load ? packetContents(load, !delivery) : idleContents) === 'receipts') {
		// The diagonal from the far corner to the near corner follows the lift.
		// An incoming read can raise an empty rack, never a future reply.
		const top = y + Math.round((nests[0][1] + nests[nests.length - 1][1]) / 2);
		// A job check uses the centre socket. Only a returned record can
		// raise a stamped card. A refused lookup raises the empty stop.
		const state = order?.actual[0]?.stamp;
		if (state) stamp(c, paper, x, top, jobs[state]);
		else if (order?.wanted[0]?.stamp || delivery?.request?.order.actual[0]?.stamp)
			stamp(c, paper, x, top, jobs.Empty);
		else if (!request?.order.actual[0]?.stamp) receiptRack(c, returns, x, top, delivery, step, order);
		return;
	}
	if (!order) return;
	for (let i = 0; i < nests.length && i < order.wells.length; i++) {
		const well = order.wells[i];
		const [dx, dy] = nests[i];
		if (well.actual) stamp(c, parts, x + dx, y + dy, pieces[well.actual.part][step]);
		else if (well.wanted) stamp(c, returns, x + dx, y + dy, stops[4][step]);
	}
}
