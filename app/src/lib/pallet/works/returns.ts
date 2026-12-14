import { frames as pieces, ghosts } from './parts.json';
import { coupled, tags } from './joints.json';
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
	const top = y - 137;
	stamp(c, sheet, x, top, frames[0][0]);
	if (!card?.slip) return;
	const { bays, late } = card.slip;
	const phase = still ? 5 : Math.min(5, Math.floor(elapsed * 10));
	for (let i = 0; i < bays.length && i < sockets.length; i++) {
		const [dx, dy] = sockets[i];
		stamp(c, sheet, x + dx, top + dy, frames[skin[bays[i].via]][phase]);
	}
	if (late) stamp(c, sheet, x - 39, top - 5, frames[5][phase]);
}

export const partArt = '/machines/pallet-parts.png';
export const jointArt = '/machines/pallet-joints.png';
const six = [0, 1, 4, 5, 8, 9];
const four = [1, 4, 5, 8];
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
		const slots = outputs && outputs.length > 2 ? four : [5, 8];
		for (const [index, slot] of slots.entries()) {
			const [dx, dy] = sockets[slot];
			const pair = outputs?.[index];
			if (pair && pair.left === pair.right) stamp(c, joints, x + dx, top + dy, coupled[pair.left][phase]);
			else if (outputs) stamp(c, sheet, x + dx, top + dy, frames[4][phase]);
			else stamp(c, joints, x + dx, top + dy, tags[index]);
		}
		return;
	}
	for (let i = 0; i < six.length; i++) {
		const [dx, dy] = sockets[six[i]];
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
) {
	const top = y - 58;
	stamp(c, sheet, x, top, frames[0][0]);
	for (let k = 0; k < rows.length; k++) {
		const m = rows[k];
		const [dx, dy] = sockets[k === 0 ? 5 : 8];
		const pose = m === active ? phase : 0;
		stamp(c, parts, x + dx, top + dy, pieces[m.component!][pose]);
		stamp(c, joints, x + dx, top + dy - 5 - pose, tags[m.connector!]);
	}
}
