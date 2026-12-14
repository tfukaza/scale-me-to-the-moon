import { stamp } from '../cargo';
import type { ModelTray } from '../../game/packet-mark';
import { cones, engines, rockets, links } from './models.json';
import { frames, sockets } from './returns.json';
import drawer from './case.json';

export const modelArt = '/machines/pallet-models.png';
const wells = [0, 1, 4, 5, 8, 9];

// Two banks, cones behind engines. The fixed badges stay at the foot of each clamp.
const seats = [
	[-25, -12],
	[-25, 10],
	[0, -19],
	[0, 17],
	[25, -12],
	[25, 10],
];
type Pen = CanvasRenderingContext2D;
type Sheet = HTMLImageElement;
/** Two components occupy one bay. A referenced field is a metal key with one to three pips. */
export function modelCase(
	c: Pen,
	sheet: Sheet,
	models: Sheet,
	x: number,
	y: number,
	tray: ModelTray,
	rows: boolean,
	phase: number,
) {
	const base = Math.round(y) + drawer.offset + 16;
	const center = Math.round(x);
	stamp(c, sheet, center, base, drawer.case);
	for (const row of tray.rows) {
		const [dx, dy] = drawer.sockets[row.id];
		const model = tray.models[row.id];
		const at = center + dx,
			top = base + dy;
		if (rows) {
			if (tray.inspected.includes(row.id))
				stamp(
					c,
					sheet,
					at,
					base,
					tray.edit === 'index' ? drawer.cache : tray.edit ? drawer.secondary : drawer.primary,
				);
			stamp(c, models, at, top - 24, tray.linkedLeft ? links[row.left] : cones[row.left]);
			stamp(c, models, at, top, tray.linkedRight ? links[row.right] : engines[row.right]);
		} else if (model >= 0) {
			stamp(c, sheet, at, base, drawer.good);
			stamp(c, models, at, top, rockets[model][phase]);
		}
	}
}
/** Original compact masters and the resulting models stay on the common orthographic pitch. */
export function modelDeck(
	c: Pen,
	sheet: Sheet,
	models: Sheet,
	x: number,
	y: number,
	tray: ModelTray | undefined,
	masters: boolean,
	pose: number,
) {
	const top = y - (masters ? 58 : 137);
	stamp(c, sheet, x, top, frames[0][0]);
	if (!tray) return;
	for (let i = 0; i < wells.length; i++) {
		const [dx, dy] = masters ? seats[i] : sockets[wells[i]];
		if (masters) {
			const id = Math.floor(i / 2);
			const item = i % 2 ? engines[tray.right[id]] : cones[tray.left[id]];
			const lift = tray.socket === i ? 6 + pose : tray.edit ? 0 : pose;
			stamp(c, models, x + dx, top + dy - lift, item);
			stamp(c, models, x + dx, top + dy + 8, links[id]);
		} else {
			const model = tray.models[i];
			if (model >= 0) stamp(c, models, x + dx, top + dy, rockets[model][pose]);
		}
	}
}
