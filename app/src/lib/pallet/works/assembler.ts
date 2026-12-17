import { engineRecipes } from './engine-recipe';
import { stampPart } from './loose-part';
import { stamp } from '../cargo';
import { frames, offset, poses, engine, rocket, stored, idle } from './assembler.json';
import { cones, engines, rockets } from './model-art';

export const assemblerArt = '/machines/pallet-assembler.png';

/** The ram and its payload follow the same projected stops. A negative
 * height sends cargo through the socket, clipping only at the bed. */
export function assemble(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	models: HTMLImageElement,
	x: number,
	y: number,
	model: number,
	progress: number,
	materials?: HTMLImageElement,
	stage?: 'engine' | 'rocket' | 'stored',
	hold = false,
) {
	const top = y - 16;
	if (progress < 0) {
		stamp(c, sheet, x, top, frames[idle]);
		return;
	}
	const sequence = stage === 'engine' ? engine : stage === 'rocket' ? rocket : stored;
	const index = Math.min(sequence.length - 1, Math.floor(progress * sequence.length));
	const { pose, gap, upper, lower, frame, joined, sink, release } = sequence[index];
	const { right } = poses[pose];
	const bed = top + offset;
	const recipe = stage === 'engine' ? engineRecipes[model] : undefined;
	const motor = recipe?.housing ?? model % engines.length;
	stamp(c, sheet, x, top, frames[pose]);
	if (joined) {
		stamp(c, models, x, bed, stage === 'engine' ? engines[motor] : rockets[model][frame], hold ? sink : release);
	} else if (recipe) {
		if (!materials) return;
		stampPart(c, materials, x - gap, bed - Math.max(0, upper), 4, 1, recipe.tank, Math.max(0, -upper));
		stampPart(c, materials, x + right, bed, 2, 1, recipe.nozzle, lower);
	} else {
		stamp(c, models, x - gap, bed - Math.max(0, upper), cones[Math.floor(model / engines.length)], Math.max(0, -upper));
		stamp(c, models, x + right, bed, engines[motor], lower);
	}
}
