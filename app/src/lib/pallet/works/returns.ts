import { frames as pieces } from './parts.json';
import type { Joint } from '../../game/packet-mark';
import { tags, bands } from './joints.json';
import { stamp } from '../cargo';
import type { Mark } from './types';
import { frames, sockets } from './returns.json';

export const returnArt = '/machines/pallet-return.png';
export const partArt = '/machines/pallet-parts.png';
export const jointArt = '/machines/pallet-joints.png';
// Three rear and three front sockets leave the long diagonals clear.
export const cargoSockets = [0, 1, 2, 7, 8, 9] as const;
const rack = [
	[-26, 3],
	[0, -10],
	[26, 3],
];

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
