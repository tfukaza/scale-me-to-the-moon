import { stamp } from '../cargo';
import type { Piece } from '../../game/resources/order';
import { gridLoad, kitFrame } from './grid-cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import { frames, tankBands } from './parts.json';

const tank = 4;
const bands = frames[tank].map(([, , w, h, x, y]) => [0, 0, w, h, x, y]);
let enamel: HTMLCanvasElement | undefined;

/** A packaged row keeps its own pallet all the way to the customer.
 * Loose stock uses the station's lift, including its revision markings. */
export function stampPiece(
	c: CanvasRenderingContext2D, parts: HTMLImageElement, cargo: HTMLImageElement,
	x: number, y: number, item: Piece, pose: number,
) {
	if (item.cargo === undefined) stampPart(c, parts, x, y, item.part, pose, item.revision);
	else gridLoad(c, cargo, kitFrame(item.cargo), x, y - groundOffset);
}

// One light mask follows the tank skin. Its transparent pixels preserve
// the steel straps, handwheel, lift and the original soft outline.
function tankEnamel() {
	const layer = document.createElement('canvas');
	const [, , w, h] = bands[bands.length - 1];
	layer.width = w;
	layer.height = h;
	const pen = layer.getContext('2d')!;
	const mask = pen.createImageData(w, h);
	for (const [x, y, light] of tankBands) {
		const i = 4 * (y * w + x);
		mask.data[i] = light;
		mask.data[i + 1] = light * 0.97;
		mask.data[i + 2] = light * 0.83;
		mask.data[i + 3] = 255;
	}
	pen.putImageData(mask, 0, 0);
	return layer;
}

/** Stripes mean revised stock. The well independently shows whether
 * this particular revision matches the customer's request. */
export function stampPart(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	x: number,
	y: number,
	part: number,
	pose: number,
	revision: number,
	sink = 0,
) {
	stamp(c, sheet, x, y, frames[part][pose], sink);
	if (part === tank && revision >= 2)
		stamp(c, enamel ??= tankEnamel(), x, y, bands[pose], sink);
}
