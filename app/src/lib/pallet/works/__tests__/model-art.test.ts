import { expect, it, vi } from 'vitest';
import { assemble } from '../assembler';
import { cones, engines, rockets } from '../model-art';
import { cone, height, rockets as shapes } from '../models.json';

it('uses the same painted nose from the infeed through each assembled pose', () => {
	const press = {} as HTMLImageElement;
	const models = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	const fitted = (model: number, phase: number) => {
		drawImage.mockClear();
		assemble(pen as CanvasRenderingContext2D, press, models, 0, 0, model, phase);
		return drawImage.mock.calls.filter(([sheet]) => sheet === models).map((call) => call.slice(1, 5));
	};
	expect(shapes).toHaveLength(3);
	expect(cones).toHaveLength(2);
	expect(rockets).toHaveLength(6);
	for (const [tint, loose] of cones.entries()) {
		const painted = ([x, y, ...rest]: number[]) => [x, y + tint * height, ...rest];
		expect(loose).toEqual(painted(cone));
		for (const [engine, poses] of shapes.entries()) {
			const id = 3 * tint + engine;
			expect(rockets[id]).toEqual(poses.map(painted));
			expect(fitted(id, 0)).toEqual([loose.slice(0, 4), engines[engine].slice(0, 4)]);
			expect(fitted(id, 5)).toEqual([rockets[id][5].slice(0, 4)]);
		}
	}
});
