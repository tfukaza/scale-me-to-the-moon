import type { Joint } from '../../game/packet-mark';
import { stamp } from '../cargo';
import { frames, offset, stops } from './press.json';
import { frames as cargo, ghosts } from './parts.json';
import { coupled, tags, bands } from './joints.json';

export const pressArt = '/machines/pallet-press.png';
const stroke = [0, 2, 4, 5];

/** Two keyed inputs share the loading stroke. Incompatible fittings stay on
 * separate carriers and recoil, leaving both connector marks visible. */
export function press(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	joints: HTMLImageElement,
	x: number,
	y: number,
	pair: Joint | undefined,
	phase: number,
) {
	const recoil = pair && phase >= 2 && !pair.wanted;
	const pose = pair ? Math.max(0, phase) + (recoil ? 4 : 0) : 0;
	const top = y - 16;
	const bed = top + offset;
	stamp(c, sheet, x, top, frames[pose]);
	const [gap, rise] = stops[pose];
	if (!pair) {
		stamp(c, parts, x - gap, bed, ghosts[4]);
		stamp(c, parts, x + gap, bed, ghosts[2]);
	} else if (!gap) {
		stamp(c, joints, x, bed, coupled[pair.left][stroke[phase - 2]]);
		if (pair.leftBand !== undefined) stamp(c, joints, x, bed + 2, bands[pair.leftBand]);
	} else {
		stamp(c, parts, x - gap, bed - rise, cargo[4][1]);
		stamp(c, parts, x + gap, bed, cargo[2][1]);
		stamp(c, joints, x - gap, bed - rise - 4, tags[pair.left]);
		stamp(c, joints, x + gap, bed - 4, tags[pair.right]);
		if (pair.leftBand !== undefined) stamp(c, joints, x - gap, bed - rise + 5, bands[pair.leftBand]);
		if (pair.rightBand !== undefined) stamp(c, joints, x + gap, bed + 5, bands[pair.rightBand]);
	}
}
