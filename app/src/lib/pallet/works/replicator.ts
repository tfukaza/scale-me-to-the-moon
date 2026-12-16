import { stamp } from '../cargo';
import { frames as chassis, mounts } from './replicator.json';
import { frames } from './parts.json';
import type { Mark } from './types';

export const replicatorArt = '/machines/pallet-replicator.png';

/** Both clamps stay empty until a clone arrives. Hold its master on the
 * left while poses 0–5 lift the new part on the right. */
export function replicate(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	parts: HTMLImageElement,
	x: number,
	y: number,
	active: Mark | undefined,
	phase: number,
) {
	const top = y - 16;
	const [span, dy] = mounts;
	const part = active?.component;
	stamp(c, sheet, x, top, chassis[part === undefined ? 0 : phase + 1]);
	if (part === undefined) return;
	stamp(c, parts, x - span, top + dy, frames[part][5]);
	stamp(c, parts, x + span, top + dy, frames[part][phase]);
}
