import { stamp } from '../cargo';
import { frames, offset, stops } from './assembler.json';
import { cones, engines, rockets } from './models.json';

export const assemblerArt = '/machines/pallet-assembler.png';

/** Reuse the two infeed carriages and the registered ram. The model is the
 * Cartesian product of the left cone and the right engine. */
export function assemble(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	models: HTMLImageElement,
	x: number,
	y: number,
	model: number,
	phase: number,
) {
	const pose = phase + 1;
	const top = y - 16;
	const bed = top + offset;
	stamp(c, sheet, x, top, frames[pose]);
	const [gap, rise, , frame] = stops[pose];
	if (gap) {
		stamp(c, models, x - gap, bed - rise, cones[Math.floor(model / 3)]);
		stamp(c, models, x + gap, bed, engines[model % 3]);
	} else {
		stamp(c, models, x, bed, rockets[model][frame]);
	}
}
