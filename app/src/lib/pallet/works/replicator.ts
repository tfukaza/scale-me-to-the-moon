import { stamp } from '../cargo';
import { frames as chassis, mounts } from './replicator.json';
import { frames, ghosts } from './parts.json';

export const replicatorArt = '/machines/pallet-replicator.png';

/** Complete single-tier Node.js rack. The physical master stays clamped at
 * the left. Idle (-1) exposes the empty die, then 0–5 lift the new part. */
export function replicate(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	x: number,
	y: number,
	part: number,
	phase: number,
) {
	const top = y - 16;
	const [span, dy] = mounts;
	stamp(c, sheet, x, top, chassis[phase + 1]);
	stamp(c, parts, x - span, top + dy, frames[part][5]);
	stamp(c, parts, x + span, top + dy, phase < 0 ? ghosts[part] : frames[part][phase]);
}
