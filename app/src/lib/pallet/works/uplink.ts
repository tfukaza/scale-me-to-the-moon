import { freightCase, rollDoor, rollShipment, tally } from './warehouse';
import { jobs } from '../receipts.json';
import { aperture, packet, stamp } from '../cargo';
import type { DockTrace } from './dock-trace';
import type { SenderTrace } from './sender-trace';
import type { Playback } from './playback';
import { frames, contact, cassettes, landing, prints, proofs, claims, reader, backstop } from './uplink.json';
import { film } from './parts.json';
import { stampPiece } from './loose-part';
import { stampKey } from './record-key';
import { dispatchFrame, fullModel, gridLoad, kitFrame, pipeFrame, renditionFrame } from './grid-cargo';
import { frames as stops } from './returns.json';
import { packetContents, type Mark } from '../../game/packet-mark';
import type { ReplayScale } from '../../game/pace';
import { groundOffset } from './workshop-camera';

export const uplinkArt = '/machines/pallet-uplink.png';

/** Scanner contact registered to the common belt, in every door pose. */
export const beltHeight = contact[1];

export function dockPipe(
	ctx: CanvasRenderingContext2D, art: HTMLImageElement,
	bed: { x: number; y: number }, delivered?: Mark,
) {
	if (!delivered) return;
	const receipt = delivered.stage === 'Save receipt';
	const frame = pipeFrame(receipt ? delivered.request?.order.actual[0]?.cargo : delivered.cargo);
	if (frame !== undefined) gridLoad(ctx, art, receipt ? kitFrame(undefined, true) : frame, bed.x, bed.y);
}

export function manifestDelivery(play: Playback, pad: number) {
	const chosen = play.chosen;
	return chosen?.pad === pad && chosen.slip ? chosen : play.stations[pad].last;
}

export function manifestPose(play: Playback, pad: number, now: number, reduced: boolean) {
	const fixed = reduced || now >= play.receipt.duration || play.chosen?.slip;
	return uplinkPose(manifestDelivery(play, pad), undefined, play.pace.screenAt(now), fixed ? undefined : play.pace);
}

/** Even a compressed visit has a readable middle third. */
function retraction(screen: number, start: number, end: number, stroke: number) {
	const dwell = Math.min(stroke, (end - start) / 3);
	return dwell > 0 ? Math.max(0, 1 - Math.min(screen - start, end - screen) / dwell) : 0;
}

function courier(
	c: CanvasRenderingContext2D, machine: HTMLImageElement,
	x: number, y: number, parcel: SenderTrace['spills'][number],
) {
	packet(c, x, y - groundOffset + 5, parcel.key, parcel.loaded);
	if (!parcel.loaded) stamp(c, machine, x, y, reader.slip[0]);
	if (parcel.selected) stamp(c, machine, x, y, reader.clip[0]);
}

function adapter(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	x: number,
	y: number,
	sender: SenderTrace,
	moving: boolean,
) {
	const { places, screen } = sender;
	const { plate, bays } = cassettes[places.length <= 2 ? 0 : places.length <= 4 ? 1 : 2];
	let bank = 0;
	if (places.length > bays.length) {
		let next = Infinity;
		for (let i = 0; i < places.length; i++) {
			const parcel = places[i];
			if (parcel && parcel.start < next) {
				next = parcel.start;
				bank = i - i % bays.length;
			}
		}
	}
	stamp(c, machine, x, y, plate);
	for (let i = 0; i < bays.length; i++) {
		// A larger serializer can reserve more positions than the viewing
		// window. Keep the active reader in sight when its bank changes.
		const parcel = places[bank + i];
		if (!parcel) continue;
		const [u, v] = bays[i];
		const px = x + u;
		const py = y + v;
		// Admission claims a place. Only the parcel occupying the adapter
		// rises to the reader, even when the entire rack filled at once.
		const rise = Math.min(160, (parcel.end - parcel.arrival) / 5);
		const sink = moving && rise > 0 ? Math.max(0, Math.round(18 * (1 - (screen - parcel.arrival) / rise))) : 0;
		if (screen < parcel.start) {
			if (sink) aperture(c, px, py - groundOffset, 11);
			courier(c, machine, px, py + sink, parcel);
			if (sink) c.restore();
			continue;
		}
		const phase = (screen - parcel.start) / (parcel.end - parcel.start);
		const lift = moving ? Math.round(6 * Math.min(1, phase * 5, (1 - phase) * 6)) : 6;
		const drop = moving ? Math.max(sink, Math.round(18 * (phase - 0.84) / 0.16)) : 0;
		stamp(c, machine, px, py, reader.jack[lift]);
		if (drop) aperture(c, px, py - groundOffset, 11);
		courier(c, machine, px, py - lift + drop, parcel);
		if (drop) c.restore();
		const step = moving ? Math.min(8, Math.floor(phase * 9)) : 4;
		stamp(c, machine, px, py - lift, reader.lens[step]);
	}
}

/** Shared by the physical case and the dock's pointer silhouette. */
export function catchHeight(sender: SenderTrace, i: number, moving: boolean) {
	const t = moving ? Math.min(1, (sender.screen - sender.spills[i].start) / 220) : 1;
	return Math.floor(i / 2) * 9 + Math.round(12 * (1 - t * t));
}

function overflow(
	c: CanvasRenderingContext2D, machine: HTMLImageElement, x: number, y: number, sender: SenderTrace, moving: boolean,
) {
	// The catch is upstream of the adapter. Rejected cases never enter
	// a sending position. A simultaneous wave lands together.
	stamp(c, machine, x, y, backstop.base);
	for (let i = 0; i < sender.spills.length; i++) {
		const parcel = sender.spills[i];
		const [u, v] = backstop.seats[i % 2];
		const py = y + v - catchHeight(sender, i, moving);
		c.globalAlpha = moving ? Math.min(1, (parcel.end - sender.screen) / 160) : 1;
		courier(c, machine, x + u, py, parcel);
	}
	c.globalAlpha = 1;
	stamp(c, machine, x, y, sender.spills.length ? backstop.closed : backstop.open);
	if (sender.refused > sender.spills.length) tally(c, x + 69, y - 87, sender.refused, '#ff997d');
}

function receiveCopy(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	cargo: HTMLImageElement,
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
		stampPiece(c, parts, cargo, x + u, y + v + drop, items[i], 0);
		if (drop) c.restore();
		if (stale) stamp(c, returns, x + u, y + v, stops[7][0]);
	}
}

function nextStroke(dock?: DockTrace, pace?: ReplayScale) {
	const next = dock?.sender?.printer?.next ?? dock?.next ?? Infinity;
	return pace && next !== Infinity ? pace.screenAt(next) : Infinity;
}

// The reader and its pointer silhouette reset together on a rapid second call.
export function uplinkPose(delivery: Mark | undefined, dock: DockTrace | undefined, screen: number, pace?: ReplayScale) {
	if (dock?.sender?.printer) delivery = dock.sender.printer.current;
	if (!delivery) return 0;
	const bad = delivery.op === 'drop' || (delivery.slip && (!delivery.slip.complete || delivery.slip.late));
	let step = 5;
	if (pace) {
		const start = pace.screenAt(delivery.at);
		const end = nextStroke(dock, pace);
		const travel = Math.min(screen - start, end - screen);
		if (travel <= 0) return 0;
		// Leave the reader engaged for the middle third of a short delivery.
		const frame = delivery.order ? Math.min(65, (end - start) / 15) : 65;
		step = Math.min(5, Math.floor(travel / frame));
	}
	return step && bad ? step + 5 : step;
}

/** The paper feeds out between the rollers. Its leading edge is part of
 * the crane's silhouette, including when the player taps the receipt. */
export function dockPrint(dock: DockTrace | undefined, delivery: Mark | undefined, pose: number) {
	if (!pose) return;
	if (dock?.sender) return prints[pose - 1];
	// A late receipt still confirms the write. Its clock shares the reader stroke.
	if (delivery?.stage === 'Save receipt') return proofs[pose - 1];
}

// A dispatch only knows the input. Roll out the actual delivery and
// expose the paper docket. A missing item trips its own mechanical stop.
export function uplink(
	c: CanvasRenderingContext2D,
	machine: HTMLImageElement,
	parts: HTMLImageElement,
	cargo: HTMLImageElement,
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
	proof?: 'claim' | 'package',
) {
	const sender = dock?.sender;
	const screen = pace?.screenAt(now) ?? 0;
	const pose = uplinkPose(delivery, dock, screen, pace);

	const print = proof === 'claim' && pose ? claims[pose - 1] : dockPrint(dock, delivery, pose);
	if (sender) overflow(c, machine, x, y, sender, !!pace);
	stamp(c, machine, x, y, frames[sender ? 0 : pose]);
	const request = preview?.request;
	const end = nextStroke(dock, pace);
	const sent = request && pace ? pace.screenAt(request.at) : 0;
	const since = screen - sent;
	const start = delivery && pace ? pace.screenAt(delivery.at) : 0;
	const loading = delivery ? Math.min(screen - start, end - screen) : -1;
	const dwell = Math.min(request?.at ? 440 : 300, (end - sent) / 2);
	const open = sender ? sender.occupied > 0 ? 1 : 0
		: delivery ? loading / 90
		: !request || since < 0 || now === 0 || !pace ? 0 : Math.min(1, (dwell - since) / 78, since / 75);
	if (!pose || sender) rollDoor(c, machine, x, y, open);
	if (print) stamp(c, machine, x, y, print);
	if (sender) adapter(c, machine, x, y, sender, !!pace);
	if (dock && dock.pending.length > 1) tally(c, x + 33, y - 15, dock.pending.length, '#a5ece9');
	if (sender) {
		if (sender.places.length > cassettes[cassettes.length - 1].bays.length && sender.occupied) tally(c, x - 60, y - 59, sender.occupied, '#ffdb92');
		if (sender.landing) receiveCopy(c, machine, parts, cargo, returns, x, y, sender.landing, screen, pace);
		return;
	}
	// A save prints proof of the committed parts.
	if (delivery?.stage === 'Save receipt' || proof === 'claim') return;
	// Keep the dispatch inspectable in transit, but clear its physical belt.
	const center = y + beltHeight;
	const load = delivery ?? preview;
	const receipts = (load ? packetContents(load, !delivery) : idleContents) === 'receipts';
	const order = delivery ? delivery.order : request?.order;
	if (!order) return;
	const parcel = delivery?.op === 'reply' ? delivery.parcel : undefined;
	// Give the whole consignment a common trip through the door. The
	// motion is confined to the interval before the next real handoff.
	let inside = 0;
	if (delivery) {
		if (pace) inside = retraction(screen, start, end, 360);
	} else if (now > 0) {
		if (!pace || !request || since < 0 || since >= dwell) return;
		const t = since / dwell;
		inside = request.at === 0 ? t : Math.abs(1 - 2 * t);
	}
	if (inside >= 1) return;
	const emerging = delivery ? screen - start <= end - screen : !!request?.at && since < dwell / 2;
	rollShipment(c, machine, x, y, inside, emerging);
	if (receipts && !proof) {
		const state = order.actual[0]?.stamp;
		if (state) stamp(c, paper, x, center, jobs[state]);
		else if (order.wanted[0]?.stamp || delivery?.request?.order.actual[0]?.stamp)
			stamp(c, paper, x, center, jobs.Empty);
		else if (order.actual.length) freightCase(c, machine, x, center, order.actual.length);
		if (inside) c.restore();
		return;
	}
	const stale = delivery?.stale?.length;
	if (stale) stamp(c, returns, x, center, stops[6][0]);
	const rendered = delivery?.product === 'rendered';
	const count = rendered ? (dock?.filmsAt(delivery.at) ?? Math.min(1, order.actual.length)) : order.actual.length;
	const media = renditionFrame(request);
	const well = order.wells[0];
	const insert = load?.kitPart;
	if (proof === 'package') gridLoad(c, cargo, fullModel + 2, x, center - groundOffset);
	else if (parcel && order.actual.length) gridLoad(c, cargo, kitFrame(parcel.kind), x, center - groundOffset);
	else if (media !== undefined && !delivery) gridLoad(c, cargo, media, x, center - groundOffset);
	else if (insert !== undefined && count && count <= 2) gridLoad(c, cargo, dispatchFrame(insert, true), x, center - groundOffset);
	else if (count > 1) freightCase(c, machine, x, center, count);
	else if (rendered && count) stamp(c, parts, x, center, film[0]);
	else if (well?.reference) stampKey(c, models, x, center, well.reference);
	else if (count) stampPiece(c, parts, cargo, x, center, order.actual[0], 0);
	else if (well?.wanted) stamp(c, returns, x, center, stops[4][0]);
	else if (request && !delivery) gridLoad(c, cargo, 0, x, center - groundOffset);
	if (stale) stamp(c, returns, x, center, stops[7][0]);
	if (delivery?.slip?.late) stamp(c, returns, x - 14, center - 3, stops[5][0]);
	if (inside) c.restore();
}
