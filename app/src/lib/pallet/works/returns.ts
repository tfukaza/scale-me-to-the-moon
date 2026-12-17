import { frames as pieces, ghosts } from './parts.json';
import { stampPart } from './loose-part';
import type { Joint } from '../../game/packet-mark';
import { coupled, tags, bands } from './joints.json';
import { stamp } from '../cargo';
import type { Mark } from './types';
import { frames, sockets } from './returns.json';

export const returnArt = '/machines/pallet-return.png';
const skin = { primary: 1, secondary: 2, cache: 3, missing: 4 };

/** A replacement receiving deck on the same four crane posts. Records rise
 * out of their sockets after delivery. A red stop leaves a missing key open.
 * Every bay remains readable at the exact reply instant and after the lift. */
export function receive(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	y: number,
	card: Mark | undefined,
	elapsed: number,
	still: boolean,
) {
	const phase = still ? 5 : Math.min(5, Math.floor(elapsed * 10));
	receiptRack(c, sheet, x, y - 137, card, phase);
}

/** The same ten wells fit the fixed crane and the lift on the moving client. */
export function receiptRack(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	top: number,
	card: Mark | undefined,
	phase: number,
	input?: Mark['order'],
) {
	stamp(c, sheet, x, top, frames[0][0]);
	// The incoming stamp is already on the carrier. Only the real reply
	// can light delivery sources, missing slots or deadline markers.
	const bays = card?.slip?.bays ?? input?.actual;
	if (!bays) return;
	for (let i = 0; i < bays.length && i < sockets.length; i++) {
		const [dx, dy] = sockets[i];
		stamp(c, sheet, x + dx, top + dy, frames[skin[bays[i].via]][phase]);
	}
	if (card?.slip?.late) stamp(c, sheet, x - 39, top - 5, frames[5][phase]);
}

export const partArt = '/machines/pallet-parts.png';
export const jointArt = '/machines/pallet-joints.png';
// Three rear and three front sockets leave the long diagonals clear.
export const cargoSockets = [0, 1, 2, 7, 8, 9] as const;
const rack = [
	[-26, 3],
	[0, -10],
	[26, 3],
];
const output = [
	[-25, -12],
	[0, -20],
	[25, -12],
	[-25, 11],
	[0, 18],
	[25, 11],
];
/** Blueprint wells belong to the customer. Only matched replies fill a well. */
export function cargoDeck(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	joints: HTMLImageElement,
	x: number,
	y: number,
	m: Mark | undefined,
	assembly: boolean,
	phase: number,
) {
	const top = y - 137;
	stamp(c, sheet, x, top, frames[0][0]);
	if (assembly) {
		const outputs = m?.assemblies;
		if (!outputs) {
			for (const [index, slot] of [5, 8].entries()) {
				const [dx, dy] = sockets[slot];
				stamp(c, joints, x + dx, top + dy, tags[index]);
			}
		} else
			for (const pair of outputs) {
				const [dx, dy] = output[pair.well];
				if (pair.wanted) {
					stamp(c, joints, x + dx, top + dy, coupled[pair.left][phase]);
					if (pair.leftBand !== undefined) stamp(c, joints, x + dx, top + dy + 2, bands[pair.leftBand]);
				} else stamp(c, sheet, x + dx, top + dy, frames[4][phase]);
			}
		return;
	}
	for (let i = 0; i < cargoSockets.length; i++) {
		const [dx, dy] = sockets[cargoSockets[i]];
		if (m?.order) {
			const well = m.order.wells[i];
			if (!well) break;
			if (well.actual) stampPart(c, parts, x + dx, top + dy, well.actual.part, 5, well.actual.revision);
			else stamp(c, sheet, x + dx, top + dy, frames[4][5]);
			continue;
		}
		const bay = m?.slip?.bays[i];
		if (bay?.via === 'missing') stamp(c, sheet, x + dx, top + dy, frames[4][phase]);
		else stamp(c, parts, x + dx, top + dy, bay ? pieces[i][phase] : ghosts[i]);
	}
	if (m?.slip?.late) stamp(c, sheet, x - 39, top - 5, frames[5][phase]);
}
export function ingredientRack(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	joints: HTMLImageElement,
	x: number,
	y: number,
	rows: readonly Mark[],
	active: Mark | undefined,
	phase: number,
	focus: Joint | undefined,
	tanks: boolean,
) {
	const top = y - 58;
	stamp(c, sheet, x, top, frames[0][0]);
	for (let k = 0; k < rows.length; k++) {
		const m = rows[k];
		const [dx, dy] = rows.length === 3 ? rack[k] : sockets[k === 0 ? 5 : 8];
		const pose = focus && (tanks ? focus.tank : focus.nozzle) === k ? 5 : m === active ? phase : 0;
		stamp(c, parts, x + dx, top + dy, pieces[m.component!][pose]);
		stamp(c, joints, x + dx, top + dy - 5 - pose, tags[m.connector!]);
		if (m.band !== undefined) stamp(c, joints, x + dx, top + dy + 4 - pose, bands[m.band]);
	}
}
