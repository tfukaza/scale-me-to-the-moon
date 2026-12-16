import { jobs } from '../receipts.json';
import { packet, stamp } from '../cargo';
import type { DockTrace } from './dock-trace';
import type { SenderTrace } from './sender-trace';
import { frames, sockets, holds, cassettes } from './uplink.json';
import { frames as pieces } from './parts.json';
import { frames as stops } from './returns.json';
import { receiptRack } from './returns';
import { packetContents, type Mark } from '../../game/packet-mark';
import type { ReplayScale } from '../../game/pace';

export const uplinkArt = '/machines/pallet-uplink.png';

/** The near edges of each square well hide its lower half. Follow the
 * 24:14 projection in whole art pixels, including on fractional DPRs. */
function aperture(c: CanvasRenderingContext2D, x: number, y: number, radius: number) {
	c.save();
	c.beginPath();
	for (let u = -radius; u < radius; u++) {
		const lip = Math.round(((radius - Math.abs(u + 0.5)) * 14) / 24);
		c.rect(x + u, y - 32, 1, 32 + lip);
	}
	c.clip();
}

/** Even a compressed visit has a readable middle third. */
function retraction(screen: number, start: number, end: number, stroke: number) {
	const dwell = Math.min(stroke, (end - start) / 3);
	return dwell > 0 ? Math.max(0, 1 - Math.min(screen - start, end - screen) / dwell) : 0;
}

function adapter(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	x: number,
	y: number,
	sender: SenderTrace,
	moving: boolean,
) {
	const { places, screen, spills } = sender;
	const { plate, bays } = cassettes[places.length <= 2 ? 0 : places.length <= 4 ? 1 : 2];
	stamp(c, machine, x, y, plate);
	for (let i = 0; i < bays.length; i++) {
		const parcel = places[i];
		if (!parcel) continue;
		const [u, v] = bays[i];
		const px = x + u;
		const py = y - 16 + v;
		// Rise once on admission. A queued load stays up until its own
		// send starts. The entire carrier clears before the fiber lights.
		const t = moving ? retraction(screen, parcel.arrival, parcel.end, Math.min(180, parcel.end - parcel.start)) : 0;
		const inset = Math.round(16 * t);
		if (inset) aperture(c, px, py, 11);
		packet(c, px, py + 5 + inset, parcel.key, parcel.loaded);
		if (inset) c.restore();
	}
}

function overflow(c: CanvasRenderingContext2D, x: number, y: number, sender: SenderTrace, moving: boolean) {
	// Two small piles by the cable gland, outside the counterfoil pockets.
	// Stagger the falls within the same indication, never the actual drops.
	for (let i = 0; i < sender.spills.length; i++) {
		const parcel = sender.spills[i];
		const t = moving ? Math.min(1, Math.max(0, (sender.screen - parcel.start - i * 40) / 300)) : 1;
		const column = i % 2;
		const px = x + 35 + Math.round((12 + 13 * column) * t);
		const py = y - 13 + Math.round((34 - 8 * column) * t * t) - Math.floor(i / 2) * 9;
		c.globalAlpha = moving ? Math.min(1, t * 4, (parcel.end - sender.screen) / 210) : 1;
		packet(c, px, py, parcel.key, parcel.loaded);
	}
	c.globalAlpha = 1;
}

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
	now: number,
	idleContents?: Mark['contents'],
	dock?: DockTrace,
	pace?: ReplayScale,
) {
	const bad = delivery?.op === 'drop' || (delivery?.slip && (!delivery.slip.complete || delivery.slip.late));
	// A short gap allows a partial stroke. Lower the carriage before the next call.
	const screen = pace?.screenAt(now) ?? 0;
	const start = pace && delivery ? pace.screenAt(delivery.at) : -Infinity;
	const end = pace && dock && dock.next !== Infinity ? pace.screenAt(dock.next) : Infinity;
	const travel = Math.min(screen - start, end - screen);
	const step = delivery ? Math.min(5, Math.max(0, Math.floor(travel / 65))) : 0;
	stamp(c, machine, x, y, frames[step && bad ? step + 5 : step]);
	const sender = dock?.sender;
	if (sender) adapter(c, machine, x, y + sockets[step][0][1] - sockets[0][0][1], sender, !!pace);
	if (dock)
		for (let i = 0; i < dock.pockets.length; i++) {
			const ticket = dock.pockets[i];
			if (!ticket) continue;
			const { request, band, visibleAt, until } = ticket;
			const [u, v] = holds[i];
			const drop = pace
				? Math.round(18 * retraction(screen, pace.screenAt(visibleAt), pace.screenAt(until), 170))
				: 0;
			if (drop === 18) continue;
			if (drop) aperture(c, x + u, y - 16 + v, 12);
			packet(c, x + u, y - 16 + v + 5 + drop, band, !sender && request.operation !== 'Read');
			if (drop) c.restore();
		}
	if (sender) {
		overflow(c, x, y, sender, !!pace);
		return;
	}
	// A save prints proof of the committed parts. Only a clone brings them back.
	if (delivery?.stage === 'Save receipt') return;
	// Keep the dispatch inspectable in transit, but clear its physical lift.
	const request = preview?.request;
	const nests = sockets[step];
	const load = delivery ?? preview;
	const receipts = (load ? packetContents(load, !delivery) : idleContents) === 'receipts';
	const leaving = request?.at === 0 && !receipts && pace && screen < 240;
	const order = delivery ? delivery.order : request && (now <= request.at || leaving) ? request.order : undefined;
	if (receipts) {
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
	// Retract the staged input through its own socket on launch. A return
	// can only begin rising after its packet has landed at the client.
	const drop = delivery
		? Math.round(28 * retraction(screen, start, end, 240))
		: leaving
			? Math.round((28 * screen) / 240)
			: 0;
	if (drop === 28) return;
	for (let i = 0; i < nests.length && i < order.wells.length; i++) {
		const well = order.wells[i];
		const [dx, dy] = nests[i];
		// The jaws bolt onto the carriage. An obsolete part rises between
		// them, behind the near lip. A missing part still gets an empty stop.
		const stale = well.actual && delivery?.stale?.includes(i);
		if (stale) stamp(c, returns, x + dx, y + dy, stops[6][step]);
		if (drop) aperture(c, x + dx, y - 16 + dy, 14);
		if (well.actual) stamp(c, parts, x + dx, y + dy + drop, pieces[well.actual.part][step]);
		else if (well.wanted) stamp(c, returns, x + dx, y + dy + drop, stops[4][step]);
		if (drop) c.restore();
		if (stale) stamp(c, returns, x + dx, y + dy, stops[7][step]);
	}
}
