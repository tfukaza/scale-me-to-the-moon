import type { Joint } from '../../game/packet-mark';
import { stamp } from '../cargo';
import { accepted, rejected, frames, offset, stops } from './press.json';
import { frames as cargo, ghosts } from './parts.json';
import { seated, turns, tags, bands } from './joints.json';

export const pressArt = '/machines/pallet-press.png';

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
	progress: number,
) {
	const path = pair?.wanted ? accepted : rejected;
	const pose = !pair ? 0 : path[Math.round(Math.max(0, Math.min(1, progress)) * (path.length - 1))];
	const top = y - 16;
	const bed = top + offset;
	stamp(c, sheet, x, top, frames[pose]);
	const { gap, rise, flip, distance } = stops[pose];
	if (!pair) {
		stamp(c, parts, x - gap, bed, ghosts[4]);
		stamp(c, parts, x + gap, bed, ghosts[2]);
	} else if (distance >= 0) {
		stamp(c, joints, x, bed, seated[pair.left][distance]);
		if (pair.leftBand !== undefined) stamp(c, joints, x, bed + 2, bands[pair.leftBand]);
	} else {
		stamp(c, parts, x - gap, bed - rise, cargo[4][1]);
		stamp(c, joints, x + gap, bed, turns[pair.right][flip]);
		stamp(c, joints, x - gap, bed - rise - 4, tags[pair.left]);
		stamp(c, joints, x + gap, bed - 4 - Math.round(flip / 8), tags[pair.right]);
		if (pair.leftBand !== undefined) stamp(c, joints, x - gap, bed - rise + 5, bands[pair.leftBand]);
		if (pair.rightBand !== undefined) stamp(c, joints, x + gap, bed + 5, bands[pair.rightBand]);
	}
}
