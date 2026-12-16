import { frames as parts } from './parts.json';
import { stamp } from '../cargo';
import { frames, offset, stops, engine, rocket } from './assembler.json';
import { cones, engines, rockets } from './model-art';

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
	materials?: HTMLImageElement,
	stage?: 'engine' | 'rocket' | 'stored',
) {
	const sequence = stage === 'engine' ? engine : stage === 'rocket' ? rocket : undefined;
	const pose = phase < 0 ? 0 : (sequence?.[phase] ?? phase + 1);
	const top = y - 16;
	const bed = top + offset;
	stamp(c, sheet, x, top, frames[pose]);
	const [gap, rise, , frame] = stops[pose];
	if (phase < 0) return;
	if (stage === 'engine') {
		// At the center the bell hides the tank's lift plate. Keep both
		// inputs visible until the ram closes on the finished engine.
		if (phase < 3) {
			if (!materials) return;
			stamp(c, materials, x - gap, bed - rise, parts[4][1]);
			stamp(c, materials, x + gap, bed, parts[2][1]);
		} else stamp(c, models, x, bed, engines[model % 3]);
	} else if (gap) {
		stamp(c, models, x - gap, bed - rise, cones[Math.floor(model / 3)]);
		stamp(c, models, stage === 'rocket' ? x : x + gap, bed, engines[model % 3]);
	} else {
		stamp(c, models, x, bed, rockets[model][frame]);
	}
}
