import type { ProductionTrace } from './production-trace';
import { gridLoad, renditionFrame } from './grid-cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import { stamp } from '../cargo';
import { pixelDigits } from '../../factory/traffic-playback';
import { jobs, paper } from '../receipts.json';
import { packetContents, type Joint } from '../../game/packet-mark';
import type { Mark } from './types';
import drawer from './case.json';
import { film, frames, ghosts } from './parts.json';
import { stampPiece } from './loose-part';
import { stampKey } from './record-key';
import { coupled, tags, bands } from './joints.json';

export const caseArt = '/machines/pallet-case.png';
const receiptsBySource = { primary: paper[0], secondary: paper[1], cache: paper[2] };
const printedNumber = /^\d{1,8}$/;

/** A centered cutaway of the actual delivery. With no delivery, the unlit
 * drawer displays a complete reference kit. The shared stamp subtracts 16
 * art pixels from its mount, so compensate once for all registered layers. */
export function openCase(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	cargo: HTMLImageElement,
	joints: HTMLImageElement,
	receipts: HTMLImageElement,
	models: HTMLImageElement,
	x: number,
	y: number,
	mark: Mark | undefined,
	options: readonly Joint[],
	focus: Mark | undefined,
	phase: number,
	saved = false,
	orderPage = 0,
	input = false,
	print?: ReturnType<ProductionTrace['renditionAt']>,
) {
	const center = Math.round(x);
	const datum = Math.round(y) + drawer.offset + 16;
	const step = Math.max(0, Math.min(5, Math.floor(phase)));
	stamp(c, sheet, center, datum, drawer.case);
	if (print) {
		const { source, receipt, copy } = print;
		for (let i = 0; i < 3; i++) {
			const [dx, dy] = drawer.sockets[i];
			const frame = i === 0 ? renditionFrame(source) : i === 1 ? (receipt ? 6 : undefined)
				: print.ready ? renditionFrame(source, true) : undefined;
			// An outstanding receipt leaves the socket dark. Only observed
			// refusals and missing copies trip its red latch.
			if (frame === undefined && !(i === 1 ? print.refused : copy)) continue;
			const light = frame === undefined ? drawer.empty : i === 2 ? drawer.good : drawer.primary;
			stamp(c, sheet, center + dx, datum, light);
			if (frame !== undefined) gridLoad(c, cargo, frame, center + dx, datum + dy - groundOffset);
		}
		return;
	}
	// A rejected pallet still held its cargo. Light the latch red without
	// drawing silhouettes for parts that were never supposed to come back.
	const dropped = !saved && !input && mark?.bufferFull && !!mark.request;
	const order = (input && mark?.input?.order) || ((saved || dropped) && mark?.request?.order) || mark?.order;
	if (order) {
		// The order still records every source piece inspected. The worker
		// hands back one film, even when several pieces went into the shot.
		if (!saved && !input && mark?.product === 'rendered') {
			const [dx, dy] = drawer.sockets[0];
			stamp(c, sheet, center + dx, datum, drawer.primary);
			stamp(c, parts, center + dx, datum + dy, film[5]);
			return;
		}
		if (!saved && !input && !order.actual.length && mark?.request?.order.actual[0]?.stamp) {
			// A missing lookup has no returned paper. Show the same empty clip as the dock.
			const [dx, dy] = drawer.sockets[0];
			stamp(c, sheet, center + dx, datum, drawer.empty);
			stamp(c, receipts, center + dx, datum + dy, jobs.Empty);
			return;
		}
		for (let i = 0; i < drawer.sockets.length; i++) {
			const well = order.wells[i + orderPage * drawer.sockets.length];
			if (!well) break;
			const [dx, dy] = drawer.sockets[i];
			if (well.reference) {
				stamp(c, sheet, center + dx, datum, drawer.primary);
				stampKey(c, models, center + dx, datum + dy, well.reference);
				continue;
			}
			const item = saved ? well.wanted : well.actual;
			if (item?.stamp || packetContents(mark, saved) === 'receipts') {
				if (!item && !well.wanted) continue;
				const light = !item ? drawer.empty : saved || (well.fits && !dropped) ? drawer[item.via] : drawer.reject;
				stamp(c, sheet, center + dx, datum, light);
				if (!item) continue;
				stamp(
					c,
					receipts,
					center + dx,
					datum + dy,
					item.stamp ? jobs[item.stamp] : receiptsBySource[item.via],
				);
				// The paper carries a record ID, never the stock number of a part.
				const id = String(item.key);
				if (printedNumber.test(id)) {
					const size = id.length <= 4 ? 2 : 1;
					const ink = c.fillStyle;
					c.fillStyle = saved || well.fits ? '#e8dfcb' : '#f89d91';
					pixelDigits(c, id, center + dx - Math.floor(((4 * id.length - 1) * size) / 2), datum - 58, size);
					c.fillStyle = ink;
				}
				continue;
			}
			if (item) {
				const light = saved ? drawer.primary : well.fits && !dropped ? drawer[item.via] : drawer.reject;
				stamp(c, sheet, center + dx, datum, light);
				stampPiece(c, parts, cargo, center + dx, datum + dy, item, 5);
			} else if (!saved && well.wanted) {
				stamp(c, sheet, center + dx, datum, drawer.empty);
				stamp(c, parts, center + dx, datum + dy, ghosts[well.wanted.part]);
			}
		}
		return;
	}
	if (!options.length) {
		const contents = (saved && mark?.stored) || mark;
		const slip = contents?.slip;
		for (let i = 0; i < drawer.sockets.length; i++) {
			const [dx, dy] = drawer.sockets[i];
			const via = slip?.bays[i]?.via ?? 'missing';
			if (!slip) {
				stamp(c, parts, center + dx, datum + dy, frames[i][5]);
			} else if (via === 'missing') {
				const old = contents?.stale?.includes(i);
				if (old || !saved) stamp(c, sheet, center + dx, datum, old ? drawer.reject : drawer.empty);
				stamp(c, parts, center + dx, datum + dy, old ? frames[i][step] : ghosts[i]);
			} else {
				stamp(c, sheet, center + dx, datum, drawer[via]);
				stamp(c, parts, center + dx, datum + dy, frames[i][step]);
			}
		}
		return;
	}

	// Each bank belongs to one tank. The nozzle position always has the same
	// offset within the bank. A skipped comparison leaves its output well empty.
	const active = focus?.pair ?? focus?.comparison;
	for (const option of options) {
		const [dx, dy] = drawer.sockets[option.well];
		const x = center + dx,
			y = datum + dy;
		const lit = active === option;
		const finished = !!mark?.assemblies;
		const pressed = finished ? mark?.assemblies?.includes(option) : focus?.pair === option;
		if (finished && !pressed) continue;
		const lamp = pressed ? (option.wanted ? drawer.good : drawer.reject) : lit ? drawer.primary : undefined;
		if (lamp) stamp(c, sheet, x, datum, lamp);
		if (pressed && option.wanted) {
			stamp(c, joints, x, y, coupled[option.left][finished ? step : 5]);
			if (option.leftBand !== undefined) stamp(c, joints, x, y + 2, bands[option.leftBand]);
			continue;
		}
		if (active && !lit) c.globalAlpha = 0.34;
		stamp(c, parts, x, y - 26, frames[4][0]);
		stamp(c, parts, x, y, frames[2][0]);
		stamp(c, joints, x - 9, y - 29, tags[option.left]);
		stamp(c, joints, x - 9, y - 3, tags[option.right]);
		if (option.leftBand !== undefined) stamp(c, joints, x + 8, y - 26, bands[option.leftBand]);
		if (option.rightBand !== undefined) stamp(c, joints, x + 8, y, bands[option.rightBand]);
		c.globalAlpha = 1;
	}
}
