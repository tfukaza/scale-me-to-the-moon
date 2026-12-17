import { jobs } from '../receipts.json';
import { aperture, packet, stamp } from '../cargo';
import type { DockTrace } from './dock-trace';
import type { SenderTrace } from './sender-trace';
import { frames, sockets, holds, cassettes, landing, prints } from './uplink.json';
import { film } from './parts.json';
import { stampPart } from './loose-part';
import { stampKey } from './record-key';
import { frames as stops } from './returns.json';
import { receiptRack } from './returns';
import { packetContents, type Mark } from '../../game/packet-mark';
import type { ReplayScale } from '../../game/pace';
import { groundOffset } from './workshop-camera';

export const uplinkArt = '/machines/pallet-uplink.png';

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
		const py = y - groundOffset + v;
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

function receiveCopy(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	returns: HTMLImageElement,
	x: number,
	y: number,
	lane: NonNullable<SenderTrace['landing']>,
	screen: number,
	pace?: ReplayScale,
) {
	stamp(c, machine, x, y, landing.plate);
	const mark = lane.current;
	if (!mark?.order) return;
	const end = pace && lane.next !== Infinity ? pace.screenAt(lane.next) : Infinity;
	const drop = pace ? Math.round(28 * retraction(screen, pace.screenAt(mark.at), end, 240)) : 0;
	if (drop === 28) return;
	// The drawer holds the two parts that actually came back. A stale
	// replacement can have an extra inspection well for the absent part.
	const items = mark.order.actual;
	for (let i = 0; i < landing.bays.length && i < items.length; i++) {
		const [u, v] = landing.bays[i];
		const stale = mark.stale?.includes(i);
		if (stale) stamp(c, returns, x + u, y + v, stops[6][0]);
		if (drop) aperture(c, x + u, y - groundOffset + v, 14);
		stampPart(c, parts, x + u, y + v + drop, items[i].part, 0, items[i].revision);
		if (drop) c.restore();
		if (stale) stamp(c, returns, x + u, y + v, stops[7][0]);
	}
}

function nextStroke(dock?: DockTrace, pace?: ReplayScale) {
	const next = dock?.sender?.printer?.next ?? dock?.next ?? Infinity;
	return pace && next !== Infinity ? pace.screenAt(next) : Infinity;
}

// The physical and clickable plates retract together for a rapid second call.
export function uplinkPose(delivery: Mark | undefined, dock: DockTrace | undefined, screen: number, pace?: ReplayScale) {
	if (dock?.sender?.printer) delivery = dock.sender.printer.current;
	if (!delivery) return 0;
	const bad = delivery.op === 'drop' || (delivery.slip && (!delivery.slip.complete || delivery.slip.late));
	const travel = pace ? Math.min(screen - pace.screenAt(delivery.at), nextStroke(dock, pace) - screen) : Infinity;
	const step = Math.min(5, Math.max(0, Math.floor(travel / 65)));
	return step && bad ? step + 5 : step;
}

// A dispatch only knows the input. Lift the actual delivery on reply and
// expose the paper docket. A missing item trips its own mechanical stop.
export function uplink(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	returns: HTMLImageElement,
	paper: HTMLImageElement,
	models: HTMLImageElement,
	x: number,
	y: number,
	preview: Mark | undefined,
	delivery: Mark | undefined,
	now: number,
	idleContents?: Mark['contents'],
	dock?: DockTrace,
	pace?: ReplayScale,
) {
	const sender = dock?.sender;
	const screen = pace?.screenAt(now) ?? 0;
	const pose = uplinkPose(delivery, dock, screen, pace);
	const step = pose > 5 ? pose - 5 : pose;
	stamp(c, machine, x, y, frames[sender ? 0 : pose]);
	if (sender) {
		if (pose) stamp(c, machine, x, y, prints[pose - 1]);
		adapter(c, machine, x, y, sender, !!pace);
	}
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
			if (drop) aperture(c, x + u, y - groundOffset + v, 12);
			packet(c, x + u, y - groundOffset + v + 5 + drop, band, !sender && request.operation !== 'Read');
			if (drop) c.restore();
		}
	if (sender) {
		if (sender.landing) receiveCopy(c, machine, parts, returns, x, y, sender.landing, screen, pace);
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
	if (receipts) {
		const order = delivery ? delivery.order : request && now <= request.at ? request.order : undefined;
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
	const order = delivery ? delivery.order : request?.order;
	if (!order) return;
	// Only the opening load starts above the deck. Later launches rise
	// through their sockets and clear before the next handoff. During a
	// rapid burst the ticket pockets alone track overlapping requests.
	let drop = 0;
	const end = nextStroke(dock, pace);
	if (delivery) {
		if (pace) drop = Math.round(28 * retraction(screen, pace.screenAt(delivery.at), end, 240));
	} else if (now > 0) {
		if (!pace || !request) return;
		const sent = pace.screenAt(request.at);
		const clear = Math.min(end, sent + (request.at === 0 ? 240 : 320));
		if (screen < sent || screen >= clear || (request.at > 0 && clear - sent < 180)) return;
		drop = Math.round(28 * (request.at === 0 ? screen / clear : retraction(screen, sent, clear, 240)));
	}
	if (drop === 28) return;
	const rendered = delivery?.product === 'rendered';
	const count = rendered ? (dock?.filmsAt(delivery.at) ?? Math.min(1, order.wells.length)) : order.wells.length;
	for (let i = 0; i < nests.length && i < count; i++) {
		const well = order.wells[i];
		const [dx, dy] = nests[i];
		// The jaws bolt onto the carriage. An obsolete part rises between
		// them, behind the near lip. A missing part still gets an empty stop.
		const stale = well?.actual && delivery?.stale?.includes(i);
		if (stale) stamp(c, returns, x + dx, y + dy, stops[6][step]);
		if (drop) aperture(c, x + dx, y - groundOffset + dy, 14);
		if (rendered) stamp(c, parts, x + dx, y + dy + drop, film[step]);
		else if (well.reference) stampKey(c, models, x + dx, y + dy + drop, well.reference);
		else if (well.actual) stampPart(c, parts, x + dx, y + dy + drop, well.actual.part, step, well.actual.revision);
		else if (well.wanted) stamp(c, returns, x + dx, y + dy + drop, stops[4][step]);
		if (drop) c.restore();
		if (stale) stamp(c, returns, x + dx, y + dy, stops[7][step]);
	}
}
