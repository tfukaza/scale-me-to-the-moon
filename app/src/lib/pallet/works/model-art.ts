import { stamp } from '../cargo';
import type { ModelTray } from '../../game/packet-mark';
import { colorTape } from '../../factory/lunar-crates';
import { pixelDigits } from '../../factory/traffic-playback';
import { cone, engines, rockets as shapes, links, height, outlineRadius } from './models.json';
import { frames, sockets } from './returns.json';
import { cargoSockets } from './returns';
import { stampPart } from './loose-part';
import drawer from './case.json';

export const modelArt = '/machines/pallet-models.png';
// Catalog value zero is orange, one is blue. Index every pose by the
// same cone × engine product used for recipes, edits and assembled orders.
const enamel = [0xf5753d, 0x52acf4];
const row = ([x, y, ...rest]: number[], tint: number) => [x, y + tint * height, ...rest];
export const cones = enamel.map((_, i) => row(cone, i));
export const rockets = enamel.flatMap((_, i) => shapes.map((poses) => poses.map((frame) => row(frame, i))));
export { engines };

/** Follow the inspected model through the controls and the receipt. An
 * engine-only order supplies the motor while the preview keeps its nose. */
export function recipeModel(preview?: ModelTray, delivery?: ModelTray) {
	const sample = Math.max(0, preview?.models[0] ?? 0);
	if (!delivery) return sample;
	const index = delivery.models[delivery.inspected[0] ?? 0];
	if (index === undefined || index < 0) return sample;
	return delivery.engineOnly ? Math.floor(sample / engines.length) * engines.length + index : index;
}

/** Expand a single neutral atlas at load time. Its lower half holds just
 * the light on the cone enamel. Metal, engines and tags stay untouched. */
export async function prepareModels(source: HTMLImageElement) {
	const canvas = document.createElement('canvas');
	const width = source.naturalWidth;
	canvas.width = width;
	canvas.height = height * Math.max(2, enamel.length);
	const c = canvas.getContext('2d', { willReadFrequently: true })!;
	c.drawImage(source, 0, 0);
	const body = c.getImageData(0, 0, width, height);
	const mask = c.getImageData(0, height, width, height);
	for (const [i, color] of enamel.entries()) {
		colorTape(body.data, mask.data, color);
		c.putImageData(body, 0, i * height);
	}
	const image = new Image();
	image.src = canvas.toDataURL();
	await image.decode();
	return image;
}

// The physical sockets are already sorted from the rear of the gantry
// to its near lip. Reserve the two shallow pairs for shorter spares in front.
// Two full rockets need the long diagonal to clear the rear exhaust.
const wells = cargoSockets.map((slot, index) => ({ slot, index, spare: false }));
const repairWells = [0, 1, 2, 4, 7, 9]
	.map((slot, index) => ({ slot, index, spare: false }))
	.concat([5, 8].map((slot, index) => ({ slot, index, spare: true })))
	.sort((a, b) => a.slot - b.slot);

// A finished item rises through the receiver. Crop its lower edge at the
// socket, keeping every pixel at its original pitch and the foot fixed.
function liftFrames([u, v, width, height, x, y]: number[]) {
	return [1, 0.8, 0.55, 0.3, 0.1, 0].map((fraction) => {
		const drop = Math.round((height - 2 * outlineRadius - 6) * fraction);
		return [u, v, width, height - drop, x, y + drop];
	});
}
const engineLift = engines.map(liftFrames);
const rocketLift = rockets.map((poses) => liftFrames(poses[5]));

function delivery(tray: ModelTray, index: number, phase: number) {
	const model = tray.models[index];
	if (model === undefined || model < 0) return;
	if (!tray.recipe && !tray.engineOnly) return rockets[model][phase];
	// Each recipe delivery updates just its own well. The rest are seated.
	const pose = tray.inspected.includes(index) ? phase : 5;
	return (tray.engineOnly ? engineLift : rocketLift)[model][pose];
}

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
/** A stamped revision sits beside the resolved part. Keep the silver
 * pips on the left exclusively for keys into the component table. */
function version(c: Pen, x: number, y: number, revision: number) {
	const ink = c.fillStyle;
	const text = String(revision);
	const width = 7 + 4 * text.length;
	c.fillStyle = '#5b6d72';
	c.fillRect(x, y, width, 9);
	c.fillStyle = '#18232f';
	c.fillRect(x, y + 1, width, 7);
	c.fillStyle = '#a6c1c7';
	c.fillRect(x + 2, y + 4, 1, 2);
	c.fillRect(x + 4, y + 4, 1, 2);
	c.fillRect(x + 3, y + 6, 1, 1);
	c.fillStyle = '#e3ecd9';
	pixelDigits(c, text, x + 6, y + 2, 1);
	c.fillStyle = ink;
}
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
	ingredients?: Sheet,
) {
	const base = Math.round(y) + drawer.offset + 16;
	const center = Math.round(x);
	stamp(c, sheet, center, base, drawer.case);
	if (rows && ingredients && tray.recipe) {
		// A key opens the shared row. Only an embedded engine occupies
		// a separate well for every rocket on the rack.
		const inner = tray.recipe;
		for (let i = 0; i < inner.engines.length; i++) {
			const [dx, dy] = drawer.sockets[i];
			const at = center + dx,
				top = base + dy;
			const { tank, nozzle, tankRevision, nozzleRevision } = inner.engines[i];
			if (i === inner.focus) stamp(c, sheet, at, base, drawer.primary);
			if (tank === undefined) stampPart(c, ingredients, at, top - 23, 4, 5, tankRevision);
			else stamp(c, models, at, top - 23, links[tank]);
			if (nozzle === undefined) stampPart(c, ingredients, at, top, 2, 5, nozzleRevision);
			else stamp(c, models, at, top, links[nozzle]);
			version(c, at + 10, top - 51, tankRevision);
			version(c, at + 10, top - 31, nozzleRevision);
			if (tray.linkedRight) stamp(c, models, at, top + 16, links[i]);
		}
		return;
	}
	for (const row of tray.rows) {
		const [dx, dy] = drawer.sockets[row.id];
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
		} else {
			const item = delivery(tray, row.id, phase);
			const rejected = tray.recipe?.rejected?.includes(row.id);
			if (!item) {
				if (rejected) stamp(c, sheet, at, base, drawer.empty);
				continue;
			}
			stamp(c, sheet, at, base, rejected ? drawer.reject : drawer.good);
			stamp(c, models, at, top, item);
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
	if (masters) {
		for (let i = 0; i < seats.length; i++) {
			const [dx, dy] = seats[i];
			const id = Math.floor(i / 2);
			const item = i % 2 ? engines[tray.right[id]] : cones[tray.left[id]];
			const lift = tray.socket === i ? 6 + pose : tray.edit ? 0 : pose;
			stamp(c, models, x + dx, top + dy - lift, item);
			stamp(c, models, x + dx, top + dy + 8, links[id]);
		}
		return;
	}
	// The old rocket leaves on the rear lift while the new motor rises
	// in front. It belongs to the prior shipment, never this inspection.
	const outgoing = tray.recipe?.withdrawal;
	if (outgoing !== undefined && pose < 5) {
		const [dx, dy] = sockets[cargoSockets[0]];
		stamp(c, models, x + dx, top + dy, rocketLift[outgoing][5 - pose]);
	}
	const berths = tray.engineOnly || tray.spares?.length ? repairWells : wells;
	for (const { slot, index, spare } of berths) {
		const [dx, dy] = sockets[slot];
		const current = spare === !!tray.engineOnly;
		const bad = current ? tray.recipe?.rejected : spare ? tray.recipe?.rejectedSpares : undefined;
		const rejected = bad?.includes(index);
		const step = current && tray.inspected.includes(index) ? pose : 5;
		const item = current ? delivery(tray, index, pose)
			: spare && tray.spares && tray.spares[index] >= 0 ? engines[tray.spares[index]] : undefined;
		if (!item) {
			if (rejected) stamp(c, sheet, x + dx, top + dy, frames[4][step]);
			continue;
		}
		if (rejected) stamp(c, sheet, x + dx, top + dy, frames[6][step]);
		stamp(c, models, x + dx, top + dy, item);
		if (rejected) stamp(c, sheet, x + dx, top + dy, frames[7][step]);
	}
}
